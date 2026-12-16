import { lookup as dnsLookup, type LookupAddress } from "node:dns";
import type { LookupFunction } from "node:net";
import { Agent } from "undici";
import { isPrivateAddress } from "@/lib/net-safety";

// ---------------------------------------------------------------------------
// SSRF protection AT CONNECT TIME. Used for every request we make to a
// user-supplied URL: monitor checks AND alert webhooks.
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

export const safeDispatcher = new Agent({
  connect: { lookup: safeLookup },
  // A fresh connection for every request (no keep-alive reuse), so each
  // check's response time includes DNS + TCP + TLS, like a real visitor's.
  pipelining: 0,
});

// fetch() hides the real reason in err.cause:
//   ENOTFOUND  = the domain doesn't exist
//   EAI_AGAIN  = the DNS server didn't answer (often YOUR network, not the site)
//   ECONNREFUSED / ECONNRESET = the server refused or dropped the connection
//   EBLOCKED   = our own SSRF guard (safeLookup above)
export function describeFetchError(err: unknown): string {
  if (!(err instanceof Error)) return String(err);
  const cause = err.cause as { code?: string; message?: string } | undefined;
  if (cause?.code === "EBLOCKED") return cause.message ?? "Blocked";
  return cause?.code ? `${err.message} (${cause.code})` : err.message;
}
