// Step 3 of an alert: the worker actually sends it, and records what happened.

import { UnrecoverableError } from "bullmq";
import { eq, sql } from "drizzle-orm";
import { db } from "@/db";
import { alertDeliveries, alertSettings, incidents, monitors, user } from "@/db/schema";
import { sendEmail } from "./email";
import { emailMessage, headline, webhookPayload, type AlertContext } from "./messages";
import { postWebhook } from "./webhook";

export type DeliverResult =
  | { status: "sent" | "skipped"; channel: string; summary: string }
  | { status: "missing" };

/**
 * Send one delivery. Throws on failure, so BullMQ retries it with backoff.
 * `finalAttempt` = BullMQ won't retry after this one, so record "failed".
 */
export async function deliver(
  deliveryId: string,
  { finalAttempt }: { finalAttempt: boolean },
): Promise<DeliverResult> {
  // Load everything fresh: the user may have changed their settings,
  // or deleted the monitor, since the alert was written.
  const [row] = await db
    .select({
      status: alertDeliveries.status,
      channel: alertDeliveries.channel,
      event: alertDeliveries.event,
      email: user.email,
      emailEnabled: alertSettings.emailEnabled,
      webhookUrl: alertSettings.webhookUrl,
      webhookSecret: alertSettings.webhookSecret,
      monitorId: monitors.id,
      monitorName: monitors.name,
      monitorUrl: monitors.url,
      incidentId: incidents.id,
      startedAt: incidents.startedAt,
      resolvedAt: incidents.resolvedAt,
      cause: incidents.cause,
    })
    .from(alertDeliveries)
    .innerJoin(user, eq(user.id, alertDeliveries.userId))
    .leftJoin(alertSettings, eq(alertSettings.userId, alertDeliveries.userId))
    .leftJoin(monitors, eq(monitors.id, alertDeliveries.monitorId))
    .leftJoin(incidents, eq(incidents.id, alertDeliveries.incidentId))
    .where(eq(alertDeliveries.id, deliveryId));

  // Deleted along with its monitor or user: nothing to send.
  if (!row) return { status: "missing" };

  const ctx: AlertContext = {
    event: row.event,
    monitor: row.monitorId
      ? { id: row.monitorId, name: row.monitorName!, url: row.monitorUrl! }
      : null,
    incident: row.incidentId
      ? {
          id: row.incidentId,
          startedAt: row.startedAt!,
          resolvedAt: row.resolvedAt,
          cause: row.cause!,
        }
      : null,
  };
  const summary = headline(ctx);

  // Idempotency: a retry or a duplicate job after it was already sent.
  if (row.status !== "pending") return { status: "skipped", channel: row.channel, summary };

  try {
    if (row.channel === "email") {
      // A test is an explicit click, so it goes out even with email off.
      if (row.event !== "test" && row.emailEnabled === false) {
        throw new UnrecoverableError("Email alerts were turned off before sending");
      }
      await sendEmail({ to: row.email, ...emailMessage(ctx) });
    } else {
      if (!row.webhookUrl || !row.webhookSecret) {
        throw new UnrecoverableError("The webhook was removed before sending");
      }
      await postWebhook(row.webhookUrl, row.webhookSecret, webhookPayload(ctx));
    }
  } catch (err) {
    // Same test BullMQ uses: the class, or just its name (survives a second
    // copy of bullmq being loaded, where instanceof would say no).
    const unrecoverable =
      err instanceof UnrecoverableError || (err as Error)?.name === "UnrecoverableError";
    const permanent = finalAttempt || unrecoverable;
    await db
      .update(alertDeliveries)
      .set({
        attempts: incrementAttempts(),
        lastError: (err instanceof Error ? err.message : String(err)).slice(0, 300),
        status: permanent ? "failed" : "pending",
      })
      .where(eq(alertDeliveries.id, deliveryId));
    throw err; // BullMQ schedules the retry (or stops, if permanent)
  }

  await db
    .update(alertDeliveries)
    .set({ status: "sent", sentAt: new Date(), attempts: incrementAttempts(), lastError: null })
    .where(eq(alertDeliveries.id, deliveryId));
  return { status: "sent", channel: row.channel, summary };
}

// attempts = attempts + 1, done by Postgres. Reading the number, adding 1
// in JavaScript and writing it back could lose a count if two ran at once.
const incrementAttempts = () => sql`${alertDeliveries.attempts} + 1`;
