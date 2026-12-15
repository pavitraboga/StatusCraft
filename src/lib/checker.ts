import { lookup as dnsLookup, type LookupAddress } from "node:dns";
import type { LookupFunction } from "node:net";
import { setTimeout as sleep } from "node:timers/promises";
import { and, eq, isNull } from "drizzle-orm";
import { Agent, fetch } from "undici";
import { db } from "@/db";
import { checks, incidents, type MonitorRow } from "@/db/schema";
import { isBlockedHost, isPrivateAddress } from "@/lib/net-safety";

// ---------------------------------------------------------------------------
// SSRF protection AT CONNECT TIME.
//
// Checking the DNS answer and THEN calling fetch() leaves a gap: fetch does
// its own, second DNS lookup, and an attacker's DNS server can answer
// "1.2.3.4" the first time and "127.0.0.1" the second ("DNS rebinding").
//
// So we hand undici (the HTTP client behind fetch) our own `lookup`
// function. It's the ONE lookup used to open the socket, and it refuses
// private addresses. Nothing can change between "checked" and "connected".
// ---------------------------------------------------------------------------
const safeLookup: LookupFunction = (hostname, options, callback) => {
  dnsLookup(hostname, { ...options, all: true }, (err, addresses: LookupAddress[]) => {
    if (err) return callback(err, "", 0);
    if (addresses.some((a) => isPrivateAddress(a.address))) {
      const blocked = Object.assign(
        new Error(`Blocked: ${hostname} resolves to a private address`),
        { code: "EBLOCKED" },
      );
      return callback(blocked, "", 0);
    }
    // Node may ask for one address or for all of them (when trying IPv4 and
    // IPv6 in parallel), so answer in the shape it asked for.
    if (options.all) return (callback as (e: null, a: LookupAddress[]) => void)(null, addresses);
    return callback(null, addresses[0].address, addresses[0].family);
  });
};

const dispatcher = new Agent({
  connect: { lookup: safeLookup },
  // A fresh connection for every check (no keep-alive reuse), so each
  // response time includes DNS + TCP + TLS, like a real visitor's first load.
  pipelining: 0,
});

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
      dispatcher,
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
      error: timedOut ? `timed out after ${monitor.timeoutMs / 1000}s` : describeError(err),
    };
  }
}

// fetch() hides the real reason in err.cause:
//   ENOTFOUND  = the domain doesn't exist
//   EAI_AGAIN  = the DNS server didn't answer (often YOUR network, not the site)
//   ECONNREFUSED / ECONNRESET = the server refused or dropped the connection
//   EBLOCKED   = our own SSRF guard (safeLookup above)
function describeError(err: unknown): string {
  if (!(err instanceof Error)) return String(err);
  const cause = err.cause as { code?: string; message?: string } | undefined;
  if (cause?.code === "EBLOCKED") return cause.message ?? "Blocked";
  return cause?.code ? `${err.message} (${cause.code})` : err.message;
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

// Probe a monitor, save the check, and open/resolve incidents.
export async function runCheck(monitor: MonitorRow): Promise<CheckOutcome> {
  const outcome = await probeConfirmed(monitor);

  // A transaction: either ALL of these writes happen, or none do.
  await db.transaction(async (tx) => {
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
      // partial unique index rejects ours and we simply skip it.
      await tx
        .insert(incidents)
        .values({ monitorId: monitor.id, cause: outcome.error ?? outcome.result })
        .onConflictDoNothing();
    } else if (outcome.result !== "down" && open) {
      await tx.update(incidents).set({ resolvedAt: new Date() }).where(eq(incidents.id, open.id));
    }
  });

  return outcome;
}
