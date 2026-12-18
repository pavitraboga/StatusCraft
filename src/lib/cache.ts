import "server-only";

import { Redis } from "ioredis";
import { cacheRedisUrl, withTimeout } from "@/lib/redis";

// ---------------------------------------------------------------------------
// A small Redis cache, using the "cache-aside" pattern:
//
//   1. Look in Redis.        Found?  -> return it (a HIT, no database work)
//   2. Not there (a MISS)?   -> load from Postgres, store it in Redis with an
//                               expiry (TTL), return it.
//
// Status pages are public, so one popular page could get thousands of
// visits a minute. With a 30s TTL, Postgres sees at most ~2 loads a minute
// per page, however many visitors there are.
//
// Redis is a SPEED-UP, never a requirement: if it's slow or down, every
// function here falls back to the database ("fail open"). The page gets
// slower, but it never breaks.
// ---------------------------------------------------------------------------

// Its own Redis server (CACHE_REDIS_URL): see redis.ts for why.
const g = globalThis as unknown as { cacheRedis?: Redis };
function client() {
  if (!g.cacheRedis) {
    g.cacheRedis = new Redis(cacheRedisUrl(), {
      enableOfflineQueue: false, // Redis down? fail right away, don't queue up
      maxRetriesPerRequest: 1,
      connectTimeout: 2000,
    });
    // ioredis keeps reconnecting by itself. Without a listener it would print
    // "Unhandled error event" on every attempt, so log at most every 30s.
    let lastLog = 0;
    g.cacheRedis.on("error", (err) => {
      if (Date.now() - lastLog < 30_000) return;
      lastLog = Date.now();
      console.warn("[cache] Redis unavailable, serving from the database:", err.message);
    });
  }
  return g.cacheRedis;
}

/**
 * The client, once it can take commands.
 * With enableOfflineQueue off, a command sent while the connection is still
 * being OPENED fails at once. So the very first request after a server
 * starts would always miss (and a cache delete would be lost). While the
 * client is starting up, wait for it; the caller's time budget still applies.
 * A connection that was LOST ("reconnecting") still fails fast: no waiting
 * on a Redis that is down.
 */
const g2 = globalThis as unknown as { cacheReady?: Promise<void> };
async function readyClient() {
  const c = client();
  if (c.status === "wait" || c.status === "connecting" || c.status === "connect") {
    // One shared promise, so 100 requests during startup add ONE listener.
    g2.cacheReady ??= new Promise<void>((resolve) =>
      c.once("ready", () => {
        g2.cacheReady = undefined;
        resolve();
      }),
    );
    await g2.cacheReady;
  }
  return c;
}

const REDIS_BUDGET_MS = 250; // a cache that's slower than the database is useless

// Version prefix: if the cached shape ever changes, bump v1 -> v2 and old
// entries are simply never read again (they expire on their own).
export const cacheKey = (...parts: string[]) => `sc:v1:${parts.join(":")}`;

// Several requests for the same missing key AT THE SAME TIME share one
// database load instead of each running their own ("single flight").
// Without it, a popular page whose entry just expired would send a burst
// of identical queries to Postgres: a "cache stampede".
const inflight = new Map<string, Promise<unknown>>();

export async function cached<T>(
  key: string,
  // A number, or a function of the loaded value (e.g. keep "not found" briefly).
  ttlSeconds: number | ((value: T) => number),
  load: () => Promise<T>,
): Promise<{ value: T; hit: boolean }> {
  try {
    const raw = await withTimeout(
      readyClient().then((c) => c.get(key)),
      REDIS_BUDGET_MS,
      "cache read",
    );
    // GET returns null when the key doesn't exist. A stored value is always
    // a JSON string, even a cached "not found" ("null"), so the two differ.
    if (raw !== null) return { value: JSON.parse(raw) as T, hit: true };
  } catch (err) {
    console.warn(`[cache] read failed for ${key}, using the database:`, (err as Error).message);
  }

  let pending = inflight.get(key) as Promise<T> | undefined;
  if (!pending) {
    pending = load().finally(() => inflight.delete(key));
    inflight.set(key, pending);
    // Store it without making the visitor wait for Redis.
    pending.then(
      (value) =>
        withTimeout(
          readyClient().then((c) =>
            c.set(
              key,
              JSON.stringify(value),
              "EX",
              typeof ttlSeconds === "function" ? ttlSeconds(value) : ttlSeconds,
            ),
          ),
          REDIS_BUDGET_MS,
          "cache write",
        ).catch((err) => console.warn(`[cache] write failed for ${key}:`, err.message)),
      () => {}, // load errors are handled by the caller below
    );
  }
  return { value: await pending, hit: false };
}

/**
 * Remove entries right away, e.g. after editing a status page, so visitors
 * see the change now instead of after the TTL. If Redis is unreachable the
 * entries still expire by themselves, so this never throws.
 */
export async function invalidate(...keys: string[]) {
  if (keys.length === 0) return;
  try {
    await withTimeout(
      readyClient().then((c) => c.del(...keys)),
      REDIS_BUDGET_MS,
      "cache delete",
    );
  } catch (err) {
    console.warn(`[cache] delete failed (entries expire on their own):`, (err as Error).message);
  }
}
