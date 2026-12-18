// Small helpers shared by everything that talks to Redis: the job queue
// (queue.ts, the worker) and the cache (cache.ts).
//
// TWO Redis servers, because they want opposite settings when memory runs out:
//   REDIS_URL        the job queue. "noeviction": refuse new writes rather
//                    than silently drop a job. Saved to disk.
//   CACHE_REDIS_URL  the cache. "allkeys-lru": throw away the least recently
//                    used entries to make room. Losing a cache entry costs one
//                    database query, so it isn't even saved to disk.

/** The job queue's Redis. */
export function redisUrl() {
  const url = process.env.REDIS_URL;
  if (!url) throw new Error("REDIS_URL is not set. Copy it from .env.example to .env.local.");
  return url;
}

/** The cache's Redis. Falls back to the queue's (fine for a quick local try). */
export function cacheRedisUrl() {
  return process.env.CACHE_REDIS_URL || redisUrl();
}

/** Rejects if `promise` takes longer than `ms`. */
export function withTimeout<T>(promise: Promise<T>, ms: number, what: string): Promise<T> {
  let timer: NodeJS.Timeout;
  return Promise.race([
    promise,
    new Promise<never>((_, reject) => {
      timer = setTimeout(() => reject(new Error(`${what} timed out after ${ms} ms`)), ms);
    }),
  ]).finally(() => clearTimeout(timer));
}
