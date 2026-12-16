// The background checker: a separate, long-running Node process.
//   npm run worker
// Run it in 2 terminals (or 2 servers) and they share the work automatically.
// That's how StatusCraft scales: more monitors -> start more workers.
//
// Why not inside Next.js? Web servers handle short requests and may be
// stopped or scaled to zero (Vercel does exactly that). A checker must run
// around the clock, so it gets its own process.

import { hostname } from "node:os";
import { Worker } from "bullmq";
import { eq } from "drizzle-orm";

import { closeDb, db } from "@/db";
import { monitors } from "@/db/schema";
import { deliver } from "@/lib/alerts/deliver";
import {
  ALERTS_QUEUE,
  closeAlertsQueue,
  sweepDeliveries,
  type AlertJob,
} from "@/lib/alerts/queue";
import { runCheck } from "@/lib/checker";
import {
  CHECKS_QUEUE,
  checksQueue,
  reconcileSchedules,
  redisUrl,
  type CheckJob,
} from "@/lib/queue";

const CONCURRENCY = Number(process.env.WORKER_CONCURRENCY ?? 10);
const RECONCILE_EVERY_MS = 5 * 60_000;
const SWEEP_EVERY_MS = 60_000;
const workerName = `${hostname()}:${process.pid}`;

const time = () => new Date().toLocaleTimeString();

const worker = new Worker<CheckJob>(
  CHECKS_QUEUE,
  // The "processor": called once per job, i.e. once per due check.
  async (job) => {
    // Always load the monitor fresh: it may have been edited, paused or
    // deleted since this job was scheduled.
    const [monitor] = await db
      .select()
      .from(monitors)
      .where(eq(monitors.id, job.data.monitorId));
    if (!monitor || monitor.isPaused) return { skipped: true };

    const outcome = await runCheck(monitor);
    const ms = outcome.responseTimeMs === null ? "—" : `${outcome.responseTimeMs} ms`;
    console.log(
      `${time()}  ${outcome.result.toUpperCase().padEnd(8)} ${ms.padStart(8)}  ${monitor.name}` +
        (outcome.error ? `  (${outcome.error})` : ""),
    );
    return outcome;
  },
  {
    connection: {
      url: redisUrl(),
      // Required by BullMQ for workers: wait for Redis to come back instead
      // of failing commands while it restarts.
      maxRetriesPerRequest: null,
    },
    concurrency: CONCURRENCY, // checks in flight at once, per worker process
    name: workerName, // shows up in Redis, so the dashboard can count workers
  },
);

worker.on("failed", (job, err) => {
  // A database error, for example. BullMQ records it, and the scheduler
  // still creates the next run, so one failure doesn't stop the monitor.
  console.error(`${time()}  JOB FAILED  ${job?.data.monitorId}: ${err.message}`);
});
worker.on("error", (err) => console.error(`${time()}  worker error: ${err.message}`));

// ---------------------------------------------------------------------------
// A second Worker in the same process, for the "alerts" queue. Its own
// concurrency, so 50 slow checks can't hold up a "site is down" email.
// ---------------------------------------------------------------------------
const alertWorker = new Worker<AlertJob>(
  ALERTS_QUEUE,
  async (job) => {
    // attemptsMade = tries that already FAILED, so this is try number +1.
    const finalAttempt = job.attemptsMade + 1 >= (job.opts.attempts ?? 1);
    const r = await deliver(job.data.deliveryId, { finalAttempt });
    if (r.status !== "missing") {
      console.log(`${time()}  ALERT ${r.status.toUpperCase().padEnd(7)} ${r.channel.padEnd(8)} ${r.summary}`);
    }
    return r;
  },
  {
    connection: { url: redisUrl(), maxRetriesPerRequest: null },
    concurrency: 5,
    name: workerName,
  },
);
alertWorker.on("failed", (job, err) => {
  const willRetry = job && job.attemptsMade < (job.opts.attempts ?? 1) && err.name !== "UnrecoverableError";
  console.error(
    `${time()}  ALERT FAILED  ${job?.data.deliveryId}: ${err.message}` +
      (willRetry ? ` (try ${job.attemptsMade} of ${job.opts.attempts}, retrying)` : " (giving up)"),
  );
});
alertWorker.on("error", (err) => console.error(`${time()}  alert worker error: ${err.message}`));

async function sweep() {
  try {
    const r = await sweepDeliveries();
    if (r.requeued || r.expired) {
      console.log(`${time()}  alert sweep: ${r.requeued} re-queued, ${r.expired} expired`);
    }
  } catch (err) {
    console.error(`${time()}  alert sweep failed:`, err);
  }
}
const sweepTimer = setInterval(sweep, SWEEP_EVERY_MS);

async function reconcile() {
  try {
    const r = await reconcileSchedules();
    console.log(
      `${time()}  schedules in sync: ${r.active} active (+${r.added} added, -${r.removed} removed)`,
    );
  } catch (err) {
    console.error(`${time()}  reconcile failed:`, err);
  }
}

console.log(`StatusCraft worker ${workerName} started (concurrency ${CONCURRENCY})`);
let reconcileTimer: NodeJS.Timeout | undefined;
void reconcile().then(() => {
  reconcileTimer = setInterval(reconcile, RECONCILE_EVERY_MS);
});

// Graceful shutdown (Ctrl+C locally, SIGTERM from Docker/servers):
// stop taking new jobs, let running checks finish, then close connections.
let shuttingDown = false;
async function shutdown(signal: string) {
  if (shuttingDown) return;
  shuttingDown = true;
  console.log(`\n${signal} received, finishing in-flight checks and alerts...`);
  clearInterval(reconcileTimer);
  clearInterval(sweepTimer);
  await Promise.all([worker.close(), alertWorker.close()]);
  await checksQueue().close();
  await closeAlertsQueue(); // runCheck queues alerts through it
  await closeDb();
  console.log("Worker stopped cleanly.");
  process.exit(0);
}
process.on("SIGINT", () => void shutdown("SIGINT"));
process.on("SIGTERM", () => void shutdown("SIGTERM"));
