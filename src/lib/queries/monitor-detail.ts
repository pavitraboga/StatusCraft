import "server-only";

import { and, desc, eq, gte, isNull, or, sql } from "drizzle-orm";
import { db } from "@/db";
import { checks, incidents } from "@/db/schema";
import { RANGES, type Bucket, type RangeKey } from "@/lib/monitor-ranges";
import { getMyMonitor } from "@/lib/queries/monitors";

const LATEST_CHECKS = 25;

// Everything the monitor page shows, for one time range.
// getMyMonitor() checks ownership first (404 if it isn't yours), so every
// query below only ever runs for the signed-in user's own monitor.
export async function getMonitorDetail(id: string, rangeKey: RangeKey) {
  const monitor = await getMyMonitor(id);
  const range = RANGES[rangeKey];

  // Line the buckets up on fixed boundaries (e.g. :00, :15, :30, :45), so a
  // bucket covers the same minutes on every page load. The last bucket is
  // the one "now" falls in, so it's still filling up.
  const asOf = Date.now();
  const end = Math.ceil(asOf / range.bucketMs) * range.bucketMs;
  const count = Math.round(range.ms / range.bucketMs);
  const start = new Date(end - count * range.bucketMs);
  const bucket = `${range.bucketMs / 1000} seconds`;
  // Raw sql`` templates get the value as-is, so send an ISO string and cast it.
  // (The query builder below, gte(...), converts Dates by itself.)
  const since = sql`${start.toISOString()}::timestamptz`;

  // A down check may still have a time (a 500 answers quickly), but it isn't
  // a real "response time", so latency math uses only non-down checks.
  const answered = sql`${checks.result} <> 'down'`;

  const [bucketRows, [summary], incidentRows, latest] = await Promise.all([
    // One row per bucket that has checks. date_bin() rounds each timestamp
    // down to the start of its bucket; GROUP BY then aggregates per bucket.
    // The index on (monitor_id, checked_at) makes the WHERE cheap.
    db.execute<{
      t: Date;
      n: number;
      down: number;
      degraded: number;
      avg: number | null;
      p95: number | null;
    }>(sql`
      select date_bin(${bucket}::interval, ${checks.checkedAt}, timestamptz '1970-01-01') as t,
             count(*)::int as n,
             (count(*) filter (where ${checks.result} = 'down'))::int as down,
             (count(*) filter (where ${checks.result} = 'degraded'))::int as degraded,
             round(avg(${checks.responseTimeMs}) filter (where ${answered}))::int as avg,
             round(percentile_cont(0.95) within group (order by ${checks.responseTimeMs})
                   filter (where ${answered}))::int as p95
      from ${checks}
      where ${checks.monitorId} = ${monitor.id} and ${checks.checkedAt} >= ${since}
      group by 1
      order by 1
    `),

    // Totals for the readouts. p95 can't be computed from the buckets'
    // p95s (percentiles don't add up), so it gets its own query.
    db.execute<{ n: number; down: number; avg: number | null; p95: number | null }>(sql`
      select count(*)::int as n,
             (count(*) filter (where ${checks.result} = 'down'))::int as down,
             round(avg(${checks.responseTimeMs}) filter (where ${answered}))::int as avg,
             round(percentile_cont(0.95) within group (order by ${checks.responseTimeMs})
                   filter (where ${answered}))::int as p95
      from ${checks}
      where ${checks.monitorId} = ${monitor.id} and ${checks.checkedAt} >= ${since}
    `),

    // Incidents that overlap the range: still open, or resolved inside it.
    db
      .select()
      .from(incidents)
      .where(
        and(
          eq(incidents.monitorId, monitor.id),
          or(isNull(incidents.resolvedAt), gte(incidents.resolvedAt, start)),
        ),
      )
      .orderBy(desc(incidents.startedAt))
      .limit(50),

    db
      .select()
      .from(checks)
      .where(eq(checks.monitorId, monitor.id))
      .orderBy(desc(checks.checkedAt))
      .limit(LATEST_CHECKS),
  ]);

  // Turn "only buckets that have checks" into a full, evenly spaced list.
  // Empty buckets (n = 0) become gaps in the chart.
  const byTime = new Map(bucketRows.map((r) => [new Date(r.t).getTime(), r]));
  const buckets: Bucket[] = Array.from({ length: count }, (_, i) => {
    const t = start.getTime() + i * range.bucketMs;
    const r = byTime.get(t);
    return r
      ? { t, n: r.n, down: r.down, degraded: r.degraded, avg: r.avg, p95: r.p95 }
      : { t, n: 0, down: 0, degraded: 0, avg: null, p95: null };
  });

  // Downtime = the part of each incident that falls inside the range.
  const downtimeMs = incidentRows.reduce((total, i) => {
    const from = Math.max(i.startedAt.getTime(), start.getTime());
    const to = i.resolvedAt ? i.resolvedAt.getTime() : asOf;
    return total + Math.max(0, to - from);
  }, 0);

  return {
    monitor,
    buckets,
    bucketMs: range.bucketMs,
    rangeStart: start.getTime(),
    rangeEnd: end,
    summary: {
      checks: summary.n,
      failed: summary.down,
      uptime: summary.n ? (100 * (summary.n - summary.down)) / summary.n : null,
      avgMs: summary.avg,
      p95Ms: summary.p95,
      downtimeMs,
    },
    incidents: incidentRows,
    latest,
    asOf,
  };
}

export type MonitorDetail = Awaited<ReturnType<typeof getMonitorDetail>>;
