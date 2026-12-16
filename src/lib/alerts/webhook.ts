// Sending a webhook: an HTTP POST of JSON to a URL the user gave us.

import { createHmac } from "node:crypto";
import { UnrecoverableError } from "bullmq";
import { fetch, type Dispatcher } from "undici";
import { isBlockedHost } from "@/lib/net-safety";
import { describeFetchError, safeDispatcher } from "@/lib/safe-fetch";
import type { WebhookPayload } from "./messages";

/**
 * The signature proves a request came from us and wasn't changed on the way:
 * HMAC-SHA256 of "<timestamp>.<body>" with the user's secret. The receiver
 * recomputes it with the same secret and compares. The timestamp is inside
 * the signature, so an old request can't be replayed later with a new time.
 */
export function signWebhook(secret: string, timestamp: number, body: string) {
  return createHmac("sha256", secret).update(`${timestamp}.${body}`).digest("hex");
}

export async function postWebhook(
  url: string,
  secret: string,
  payload: WebhookPayload,
  // Only tests pass their own; real alerts always use the SSRF-safe one.
  { dispatcher = safeDispatcher }: { dispatcher?: Dispatcher } = {},
) {
  // A user-supplied URL, so the same SSRF rules as monitors apply.
  if (isBlockedHost(new URL(url).hostname)) {
    throw new UnrecoverableError("Blocked: private or internal address");
  }

  const body = JSON.stringify(payload);
  const timestamp = Math.floor(Date.now() / 1000);
  let res;
  try {
    res = await fetch(url, {
      method: "POST",
      dispatcher,
      redirect: "manual", // a redirect could point at a private address
      signal: AbortSignal.timeout(10_000),
      headers: {
        "content-type": "application/json",
        "user-agent": "StatusCraft/0.1 (alerts)",
        "x-statuscraft-event": payload.event,
        "x-statuscraft-timestamp": String(timestamp),
        "x-statuscraft-signature": `v1=${signWebhook(secret, timestamp, body)}`,
      },
      body,
    });
  } catch (err) {
    if (err instanceof DOMException && err.name === "TimeoutError") {
      throw new Error("No answer within 10s");
    }
    const cause = (err as { cause?: { code?: string } }).cause;
    if (cause?.code === "EBLOCKED") throw new UnrecoverableError(describeFetchError(err));
    throw new Error(describeFetchError(err));
  }
  await res.body?.cancel();
  if (res.status >= 200 && res.status < 300) return res.status;

  // 4xx = the receiver looked at our request and refused it (wrong URL,
  // deleted channel...). Sending the same request again won't change that,
  // so UnrecoverableError tells BullMQ to stop retrying. Except 408 (timeout)
  // and 429 (slow down), which ARE worth another try later.
  const reason = `HTTP ${res.status}`;
  if (res.status >= 400 && res.status < 500 && res.status !== 408 && res.status !== 429) {
    throw new UnrecoverableError(reason);
  }
  throw new Error(reason); // 3xx, 5xx: retry with backoff
}
