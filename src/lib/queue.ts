import { createHash } from "node:crypto";
import { Queue } from "bullmq";
import { db } from "@/db";
import { monitors } from "@/db/schema";

// ---------------------------------------------------------------------------
// The job queue, shared by the web app (which changes schedules when you
// edit monitors) and the worker (which runs the checks).
//
// How it works: each active monitor gets one BullMQ "job scheduler" in Redis,
// e.g. "monitor:<id> every 60s". BullMQ turns that into one "check" job per
// interval, and whichever worker is free picks it up. Run 3 workers and
// BullMQ guarantees each job still runs exactly once.
// ---------------------------------------------------------------------------

export const CHECKS_QUEUE = "checks";
export type CheckJob = { monitorId: string };

export function redisUrl() {
  const url = process.env.REDIS_URL;
  if (!url) throw new Error("REDIS_URL is not set. Copy it from .env.example to .env.local.");
  return url;
}

// One Queue object per process (kept on globalThis so Next.js hot reload
// doesn't open a new Redis connection on every save).
const g = globalThis as unknown as { checksQueue?: Queue<CheckJob> };

export function checksQueue() {
  g.checksQueue ??= new Queue<CheckJob>(CHECKS_QUEUE, {
    connection: {
      url: redisUrl(),
      // Fail fast instead of queueing commands in memory while Redis is down.
      // A web request should get an error quickly, not hang forever.
      enableOfflineQueue: false,
    },
  });
  return g.checksQueue;
}

const schedulerId = (monitorId: string) => `monitor:${monitorId}`;

// Spread the checks out. Without this, every "every 60s" monitor would fire
// in the same millisecond: a burst of requests, then 59s of nothing.
// Hashing the id gives each monitor its own fixed position within the interval.
function offsetFor(monitorId: string, everyMs: number) {
  return createHash("sha1").update(monitorId).digest().readUInt32BE(0) % everyMs;
}

type Schedulable = { id: string; intervalSeconds: number; isPaused: boolean };

/** Create or update a monitor's schedule (or remove it if paused). */
export async function scheduleMonitor(m: Schedulable) {
  if (m.isPaused) return unscheduleMonitor(m.id);
  const every = m.intervalSeconds * 1000;
  await checksQueue().upsertJobScheduler(
    schedulerId(m.id),
    { every, offset: offsetFor(m.id, every) },
    {
      name: "check",
      data: { monitorId: m.id },
      // Keep Redis small: remember only recent finished jobs.
      // (The real history lives in Postgres, in the checks table.)
      opts: { removeOnComplete: { count: 500 }, removeOnFail: { age: 24 * 3600 } },
    },
  );
}

export async function unscheduleMonitor(monitorId: string) {
  await checksQueue().removeJobScheduler(schedulerId(monitorId));
}

/**
 * Make Redis match Postgres: add missing schedules, fix changed intervals,
 * remove schedules for deleted or paused monitors.
 * Runs when a worker starts and every few minutes after. So even if the web
 * app couldn't reach Redis when you edited a monitor, it heals by itself.
 */
export async function reconcileSchedules() {
  const queue = checksQueue();
  const rows = await db
    .select({
      id: monitors.id,
      intervalSeconds: monitors.intervalSeconds,
      isPaused: monitors.isPaused,
    })
    .from(monitors);
  const wanted = new Map(rows.filter((r) => !r.isPaused).map((r) => [schedulerId(r.id), r]));

  const existing = await queue.getJobSchedulers(0, -1);
  const existingEvery = new Map(existing.map((s) => [s.key, s.every]));

  let removed = 0;
  for (const key of existingEvery.keys()) {
    if (!wanted.has(key)) {
      await queue.removeJobScheduler(key);
      removed++;
    }
  }

  let added = 0;
  for (const [key, m] of wanted) {
    // Only touch schedules that are missing or wrong, so we don't shift
    // the timing of ones that are already fine.
    if (Number(existingEvery.get(key)) !== m.intervalSeconds * 1000) {
      await scheduleMonitor(m);
      added++;
    }
  }
  return { active: wanted.size, added, removed };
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

/**
 * For the web app: update a schedule, but never let a Redis problem break
 * saving a monitor. Postgres has already been updated, and the worker's
 * reconcile loop will fix the schedule later.
 */
export async function syncScheduleSafely(action: () => Promise<unknown>) {
  try {
    await withTimeout(action(), 2000, "Redis schedule update");
  } catch (err) {
    console.error("[queue] schedule not updated, reconcile will fix it:", err);
  }
}
