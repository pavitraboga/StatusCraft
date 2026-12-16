import { setTimeout as sleep } from "node:timers/promises";
import { and, eq, isNull } from "drizzle-orm";
import { fetch } from "undici";
import { db } from "@/db";
import { checks, incidents, type MonitorRow } from "@/db/schema";
import { createDeliveries } from "@/lib/alerts/outbox";
import { enqueueDeliveriesSafely } from "@/lib/alerts/queue";
import { isBlockedHost } from "@/lib/net-safety";
import { describeFetchError, safeDispatcher } from "@/lib/safe-fetch";

export interface CheckOutcome {
  result: "up" | "degraded" | "down";
  statusCode: number | null;
  responseTimeMs: number | null;
  error: string | null;
}

// Ping one URL once and classify the answer. Pure network logic, no database.
export async function probe(monitor: MonitorRow): Promise<CheckOutcome> {
  // IP addresses typed directly into the URL skip DNS (and so safeLookup),
  // so check them here.
  if (isBlockedHost(new URL(monitor.url).hostname)) {
    return {
      result: "down",
      statusCode: null,
      responseTimeMs: null,
      error: "Blocked: private or internal address",
    };
  }

  const started = performance.now();
  try {
    const res = await fetch(monitor.url, {
      method: monitor.method,
      // Our SSRF-safe connection (see safe-fetch.ts).
      dispatcher: safeDispatcher,
      // "manual", not "follow": a redirect to http://10.0.0.1/ would be an IP
      // address (no DNS, so no safeLookup). A 3xx answer still proves the
      // site is up, so we count it as success.
      redirect: "manual",
      // Give up after timeoutMs. Without this, a hanging server would
      // block the check forever.
      signal: AbortSignal.timeout(monitor.timeoutMs),
      headers: { "user-agent": "StatusCraft/0.1 (uptime monitor)" },
    });
    const responseTimeMs = Math.round(performance.now() - started);
    // We only care about the status and timing, so don't download the body.
    await res.body?.cancel();

    // 2xx = OK, 3xx = redirect (site answered). 4xx/5xx = something's wrong.
    if (res.status >= 400) {
      return { result: "down", statusCode: res.status, responseTimeMs, error: `HTTP ${res.status}` };
    }
    const slow = responseTimeMs > monitor.degradedThresholdMs;
    return {
      result: slow ? "degraded" : "up",
      statusCode: res.status,
      responseTimeMs,
      error: slow ? `Slow response (${responseTimeMs} ms)` : null,
    };
  } catch (err) {
    const timedOut = err instanceof DOMException && err.name === "TimeoutError";
    return {
      result: "down",
      statusCode: null,
      responseTimeMs: null,
      error: timedOut ? `timed out after ${monitor.timeoutMs / 1000}s` : describeFetchError(err),
    };
  }
}

// If a check fails, wait a moment and try once more before believing it.
// One dropped packet or Wi-Fi hiccup shouldn't wake someone up at 3am.
const CONFIRM_DELAY_MS = 3000;

export async function probeConfirmed(monitor: MonitorRow): Promise<CheckOutcome> {
  const first = await probe(monitor);
  if (first.result !== "down") return first;
  await sleep(CONFIRM_DELAY_MS);
  return probe(monitor); // the second answer is the one we record
}

// Probe a monitor, save the check, open/resolve incidents, and queue alerts.
export async function runCheck(monitor: MonitorRow): Promise<CheckOutcome> {
  const outcome = await probeConfirmed(monitor);

  // A transaction: either ALL of these writes happen, or none do.
  const deliveryIds = await db.transaction(async (tx) => {
    await tx.insert(checks).values({ monitorId: monitor.id, ...outcome });

    const [open] = await tx
      .select({ id: incidents.id })
      .from(incidents)
      .where(and(eq(incidents.monitorId, monitor.id), isNull(incidents.resolvedAt)));

    // An incident is an OUTAGE: only "down" opens one. A slow ("degraded")
    // response is still an answer, so it shows on the chart but doesn't
    // count as an incident, and it closes an open one.
    if (outcome.result === "down" && !open) {
      // onConflictDoNothing: if another worker opened one a moment ago, the
      // partial unique index rejects ours, nothing is returned, and we send
      // no alert (the other worker does).
      const [opened] = await tx
        .insert(incidents)
        .values({ monitorId: monitor.id, cause: outcome.error ?? outcome.result })
        .onConflictDoNothing()
        .returning({ id: incidents.id });
      if (opened) return createDeliveries(tx, monitor, opened.id, "down");
    } else if (outcome.result !== "down" && open) {
      await tx.update(incidents).set({ resolvedAt: new Date() }).where(eq(incidents.id, open.id));
      return createDeliveries(tx, monitor, open.id, "recovered");
    }
    return [];
  });

  // AFTER the commit: hand the alerts to the queue. If Redis is down right
  // now, the rows stay "pending" and the worker's sweep queues them later.
  if (deliveryIds.length > 0) await enqueueDeliveriesSafely(deliveryIds);

  return outcome;
}
