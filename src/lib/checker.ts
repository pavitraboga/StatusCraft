import { lookup } from "node:dns/promises";
import { isIP } from "node:net";
import { and, eq, isNull } from "drizzle-orm";
import { db } from "@/db";
import { checks, incidents, type MonitorRow } from "@/db/schema";
import { isBlockedHost, isPrivateAddress } from "@/lib/net-safety";

// Look up the address(es) behind the hostname and refuse private ones.
// The form already rejects obviously-internal URLs, but DNS can change at any
// time: "my-site.example" could point to 127.0.0.1 tomorrow. So re-check on
// every probe. (A determined attacker can still race DNS between this lookup
// and fetch's own lookup, called "DNS rebinding". Fully closing that needs a
// custom HTTP agent that connects to the exact IP we checked. Noted for later.)
async function assertPublicTarget(url: string): Promise<string | null> {
  const { hostname } = new URL(url);
  if (isBlockedHost(hostname)) return "Blocked: private or internal address";
  if (isIP(hostname.replace(/^\[|\]$/g, ""))) return null; // already checked above
  try {
    const addresses = await lookup(hostname, { all: true });
    if (addresses.some((a) => isPrivateAddress(a.address))) {
      return "Blocked: hostname resolves to a private address";
    }
    return null;
  } catch (err) {
    // ENOTFOUND = the name doesn't exist; EAI_AGAIN / ETIMEOUT = DNS server
    // didn't answer in time (often your own network, not the site).
    const code = (err as { code?: string }).code ?? "unknown error";
    return `DNS lookup failed for ${hostname} (${code})`;
  }
}

export interface CheckOutcome {
  result: "up" | "degraded" | "down";
  statusCode: number | null;
  responseTimeMs: number | null;
  error: string | null;
}

// Ping one URL and classify the answer. Pure network logic, no database.
export async function probe(monitor: MonitorRow): Promise<CheckOutcome> {
  const blocked = await assertPublicTarget(monitor.url);
  if (blocked) {
    return { result: "down", statusCode: null, responseTimeMs: null, error: blocked };
  }

  const started = performance.now();
  try {
    const res = await fetch(monitor.url, {
      method: monitor.method,
      // "manual", not "follow": a public URL could redirect to
      // http://169.254.169.254/ and bypass the address check above.
      // A 3xx answer still proves the site is up, so we count it as success.
      redirect: "manual",
      // Give up after timeoutMs. Without this, a hanging server would
      // block the check forever.
      signal: AbortSignal.timeout(monitor.timeoutMs),
      headers: { "user-agent": "StatusCraft/0.1 (uptime monitor)" },
      cache: "no-store",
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
