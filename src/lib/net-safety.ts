import { isIP } from "node:net";

// ---------------------------------------------------------------------------
// SSRF protection. "Server-Side Request Forgery" = tricking OUR server into
// making requests on the attacker's behalf.
//
// A monitoring service fetches any URL a user types in. Without this, someone
// could add a "monitor" for:
//   http://localhost:5432          -> probe our own database port
//   http://169.254.169.254/...     -> read cloud credentials (AWS/GCP metadata)
//   http://10.0.0.5/admin          -> reach machines on our private network
// and use the check results to map our internal network. So we refuse any
// URL that points to a private, loopback or link-local address.
// ---------------------------------------------------------------------------

// Hostnames that are always internal, whatever DNS says.
const INTERNAL_NAMES = [/^localhost$/i, /\.localhost$/i, /\.local$/i, /\.internal$/i];

function ipv4ToNumber(ip: string) {
  return ip.split(".").reduce((acc, part) => acc * 256 + Number(part), 0);
}

// [network, prefix length]: e.g. 10.0.0.0/8 = every address starting with 10.
const PRIVATE_V4: [string, number][] = [
  ["0.0.0.0", 8], // "this network"
  ["10.0.0.0", 8], // private
  ["100.64.0.0", 10], // carrier-grade NAT
  ["127.0.0.0", 8], // loopback (localhost)
  ["169.254.0.0", 16], // link-local: cloud metadata lives here
  ["172.16.0.0", 12], // private
  ["192.168.0.0", 16], // private
  ["224.0.0.0", 4], // multicast
  ["240.0.0.0", 4], // reserved + broadcast
];

function isPrivateV4(ip: string) {
  const n = ipv4ToNumber(ip);
  return PRIVATE_V4.some(([net, bits]) => {
    const size = 2 ** (32 - bits);
    const start = ipv4ToNumber(net);
    return n >= start && n < start + size;
  });
}

function isPrivateV6(ip: string) {
  const a = ip.toLowerCase();
  if (a === "::" || a === "::1") return true; // unspecified, loopback
  const mapped = a.match(/^::ffff:(\d+\.\d+\.\d+\.\d+)$/); // IPv4 written as IPv6
  if (mapped) return isPrivateV4(mapped[1]);
  return /^f[cd]/.test(a) || /^fe[89ab]/.test(a); // unique-local fc00::/7, link-local fe80::/10
}

/** True for an IP address we must never send requests to. */
export function isPrivateAddress(ip: string) {
  const version = isIP(ip);
  if (version === 4) return isPrivateV4(ip);
  if (version === 6) return isPrivateV6(ip);
  return false;
}

/**
 * Checks what we can see in the URL itself (no network access): internal
 * names, and IP addresses typed directly. A public-looking NAME can still
 * resolve to a private IP, so the checker ALSO checks the resolved address
 * right before each request (see src/lib/checker.ts).
 */
export function isBlockedHost(hostname: string) {
  const host = hostname.replace(/^\[|\]$/g, ""); // URL keeps IPv6 in [brackets]
  if (isIP(host)) return isPrivateAddress(host);
  if (!host.includes(".")) return true; // single-label names like "router" are internal
  return INTERNAL_NAMES.some((re) => re.test(host));
}
