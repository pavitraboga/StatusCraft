import { and, eq, isNull } from "drizzle-orm";
import { db } from "@/db";
import { checks, incidents, type MonitorRow } from "@/db/schema";

export interface CheckOutcome {
  result: "up" | "degraded" | "down";
  statusCode: number | null;
  responseTimeMs: number | null;
  error: string | null;
}

// Ping one URL and classify the answer. Pure network logic, no database.
export async function probe(monitor: MonitorRow): Promise<CheckOutcome> {
  const started = performance.now();
  try {
    const res = await fetch(monitor.url, {
      method: monitor.method,
      redirect: "follow",
      // Give up after timeoutMs. Without this, a hanging server would
      // block the check forever.
      signal: AbortSignal.timeout(monitor.timeoutMs),
      headers: { "user-agent": "StatusCraft/0.1 (uptime monitor)" },
      cache: "no-store",
    });
    const responseTimeMs = Math.round(performance.now() - started);
    // We only care about the status and timing, so don't download the body.
    await res.body?.cancel();

    if (!res.ok) {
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
      error: timedOut ? `timed out after ${monitor.timeoutMs / 1000}s` : describeError(err),
    };
  }
}

// fetch() hides the real reason (DNS failure, refused connection...) in err.cause.
function describeError(err: unknown): string {
  if (err instanceof Error) {
    const cause = err.cause as { code?: string } | undefined;
    return cause?.code ? `${err.message} (${cause.code})` : err.message;
  }
  return String(err);
}

// Probe a monitor, save the check, and open/resolve incidents.
export async function runCheck(monitor: MonitorRow): Promise<CheckOutcome> {
  const outcome = await probe(monitor);

  // A transaction: either ALL of these writes happen, or none do.
  await db.transaction(async (tx) => {
    await tx.insert(checks).values({ monitorId: monitor.id, ...outcome });

    const [open] = await tx
      .select({ id: incidents.id })
      .from(incidents)
      .where(and(eq(incidents.monitorId, monitor.id), isNull(incidents.resolvedAt)));

    if (outcome.result !== "up" && !open) {
      // onConflictDoNothing: if another worker opened one a moment ago, the
      // partial unique index rejects ours and we simply skip it.
      await tx
        .insert(incidents)
        .values({ monitorId: monitor.id, cause: outcome.error ?? outcome.result })
        .onConflictDoNothing();
    } else if (outcome.result === "up" && open) {
      await tx.update(incidents).set({ resolvedAt: new Date() }).where(eq(incidents.id, open.id));
    }
  });

  return outcome;
}
