// Step 2 of an alert: put the delivery on the "alerts" queue, so a worker
// sends it with retries. Separate from the "checks" queue so a slow email
// server can never delay the checks.

import { Queue } from "bullmq";
import { and, eq, gt, lt } from "drizzle-orm";
import { db } from "@/db";
import { alertDeliveries } from "@/db/schema";
import { redisUrl, withTimeout } from "@/lib/redis";

export const ALERTS_QUEUE = "alerts";
export type AlertJob = { deliveryId: string };

// 6 tries with exponential backoff: waits of 30s, 1m, 2m, 4m, 8m between
// them, so we keep trying for about 15 minutes before giving up.
export const ALERT_ATTEMPTS = 6;
const BACKOFF_MS = 30_000;

const g = globalThis as unknown as { alertsQueue?: Queue<AlertJob> };

export function alertsQueue() {
  g.alertsQueue ??= new Queue<AlertJob>(ALERTS_QUEUE, {
    connection: { url: redisUrl(), enableOfflineQueue: false },
  });
  return g.alertsQueue;
}

export async function closeAlertsQueue() {
  await g.alertsQueue?.close();
  g.alertsQueue = undefined;
}

export async function enqueueDeliveries(ids: string[]) {
  if (ids.length === 0) return;
  await alertsQueue().addBulk(
    ids.map((deliveryId) => ({
      name: "deliver",
      data: { deliveryId },
      opts: {
        // A fixed job id = BullMQ ignores a second add of the same delivery.
        // So the sweep below can re-add freely without sending twice.
        jobId: `delivery-${deliveryId}`,
        attempts: ALERT_ATTEMPTS,
        backoff: { type: "exponential", delay: BACKOFF_MS },
        removeOnComplete: { age: 24 * 3600, count: 1000 },
        removeOnFail: { age: 7 * 24 * 3600 },
      },
    })),
  );
}

/** For the checker and the web app: never let a Redis problem fail the caller. */
export async function enqueueDeliveriesSafely(ids: string[]) {
  try {
    await withTimeout(enqueueDeliveries(ids), 2000, "Redis alert enqueue");
  } catch (err) {
    console.error("[alerts] not queued yet, the sweep will retry:", err);
  }
}

/**
 * The outbox sweep, run by the worker every minute. Any delivery still
 * "pending" after a minute was probably never queued (Redis was down when
 * the incident opened), so queue it now. Give up on ones older than a day:
 * a "down" alert that arrives tomorrow is noise, not help.
 */
export async function sweepDeliveries() {
  const now = Date.now();
  const expired = await db
    .update(alertDeliveries)
    .set({ status: "failed", lastError: "Never delivered within 24 hours" })
    .where(
      and(
        eq(alertDeliveries.status, "pending"),
        lt(alertDeliveries.createdAt, new Date(now - 24 * 3600_000)),
      ),
    )
    .returning({ id: alertDeliveries.id });

  const stuck = await db
    .select({ id: alertDeliveries.id })
    .from(alertDeliveries)
    .where(
      and(
        eq(alertDeliveries.status, "pending"),
        lt(alertDeliveries.createdAt, new Date(now - 60_000)),
        gt(alertDeliveries.createdAt, new Date(now - 24 * 3600_000)),
      ),
    )
    .limit(500);
  await enqueueDeliveries(stuck.map((r) => r.id));
  return { requeued: stuck.length, expired: expired.length };
}
