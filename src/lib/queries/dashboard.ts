import "server-only";

import { asc, eq, sql } from "drizzle-orm";
import { db } from "@/db";
import { checks, monitors } from "@/db/schema";
import { getCurrentUser } from "@/lib/session";
import {
  HISTORY_DAYS,
  LATENCY_POINTS,
  type DayStatus,
  type MonitorStatus,
  type MonitorView,
} from "@/lib/types";

// Everything the Overview page needs, in 5 queries total, NOT 5 per monitor.
// Drizzle's query builder covers simple queries; for window/lateral/aggregate
// SQL we use the sql`` template, which still escapes every ${value} safely.
// (Querying inside a loop over monitors is the classic "N+1" mistake: with
// 500 monitors that would be 2,500 round-trips to the database.)
// Returns `asOf` too: the moment the data was read. Components use it for
// "12s ago" labels instead of calling Date.now() while rendering.
//
// SECURITY: these functions take NO user id argument. They ask the Data
// Access Layer who's signed in, so no caller can ever request another
// user's monitors by passing a different id.
export async function getDashboardMonitors(): Promise<{ monitors: MonitorView[]; asOf: number }> {
  const { id: userId } = await getCurrentUser();

  // "This user's monitor ids", reused as a filter in the check queries below.
  const mine = sql`(select id from ${monitors} where user_id = ${userId})`;

  // Promise.all sends all 5 queries at once instead of waiting for each.
  const [monitorRows, latestRows, recentRows, dailyRows, uptimeRows] = await Promise.all([
    db
      .select()
      .from(monitors)
      .where(eq(monitors.userId, userId))
      .orderBy(asc(monitors.createdAt)),

    // The newest check per monitor. LATERAL = "run this subquery once per
    // monitor row". Each run is a single index lookup on
    // (monitor_id, checked_at desc), so it stays fast however big checks gets.
    db.execute<{
      monitor_id: string;
      result: "up" | "degraded" | "down";
      response_time_ms: number | null;
      checked_at: Date;
      error: string | null;
    }>(sql`
      select m.id as monitor_id, c.result, c.response_time_ms, c.checked_at, c.error
      from ${monitors} m
      cross join lateral (
        select result, response_time_ms, checked_at, error
        from ${checks}
        where ${checks}.monitor_id = m.id
        order by checked_at desc
        limit 1
      ) c
      where m.user_id = ${userId}
    `),

    // The last N checks per monitor, for the trace. Same LATERAL trick.
    db.execute<{ monitor_id: string; response_time_ms: number | null; result: string }>(sql`
      select m.id as monitor_id, c.response_time_ms, c.result
      from ${monitors} m
      cross join lateral (
        select response_time_ms, result, checked_at
        from ${checks}
        where ${checks}.monitor_id = m.id
        order by checked_at desc
        limit ${LATENCY_POINTS}
      ) c
      where m.user_id = ${userId}
      order by m.id, c.checked_at asc
    `),

    // One row per monitor per day: was there any outage or slowness that day?
    db.execute<{ monitor_id: string; day: string; any_down: boolean; any_degraded: boolean }>(sql`
      select monitor_id,
             to_char(date_trunc('day', checked_at at time zone 'UTC'), 'YYYY-MM-DD') as day,
             bool_or(result = 'down') as any_down,
             bool_or(result = 'degraded') as any_degraded
      from ${checks}
      where checked_at >= now() - make_interval(days => ${HISTORY_DAYS})
        and monitor_id in ${mine}
      group by 1, 2
    `),

    // Uptime % = checks that weren't "down" / all checks, over 30 days.
    db.execute<{ monitor_id: string; uptime: number }>(sql`
      select monitor_id,
             100.0 * count(*) filter (where result <> 'down') / count(*) as uptime
      from ${checks}
      where checked_at >= now() - interval '30 days'
        and monitor_id in ${mine}
      group by monitor_id
    `),
  ]);

  // Turn the flat query results into lookups keyed by monitor id.
  const latestBy = new Map(latestRows.map((c) => [c.monitor_id, c]));
  const uptimeBy = new Map(uptimeRows.map((r) => [r.monitor_id, Number(r.uptime)]));

  const latencyBy = new Map<string, (number | null)[]>();
  for (const r of recentRows) {
    const list = latencyBy.get(r.monitor_id) ?? [];
    list.push(r.result === "down" ? null : r.response_time_ms);
    latencyBy.set(r.monitor_id, list);
  }

  const dayBy = new Map<string, DayStatus>();
  for (const r of dailyRows) {
    dayBy.set(`${r.monitor_id}:${r.day}`, r.any_down ? "down" : r.any_degraded ? "degraded" : "up");
  }
  const days = lastNDays(HISTORY_DAYS);

  const views = monitorRows.map((m): MonitorView => {
    const latest = latestBy.get(m.id);
    const status: MonitorStatus = m.isPaused ? "paused" : (latest?.result ?? "pending");
    return {
      id: m.id,
      name: m.name,
      url: m.url,
      status,
      responseTimeMs: latest?.response_time_ms ?? null,
      uptime30d: uptimeBy.get(m.id) ?? null,
      // Raw SQL results skip Drizzle's type mapping, so convert explicitly.
      lastCheckedAt: latest ? new Date(latest.checked_at) : null,
      lastError: latest?.error ?? null,
      intervalSeconds: m.intervalSeconds,
      history: days.map((d) => dayBy.get(`${m.id}:${d}`) ?? "nodata"),
      latency: latencyBy.get(m.id) ?? [],
    };
  });

  return { monitors: views, asOf: Date.now() };
}

// ["2026-10-31", ..., "2026-12-14"]: UTC dates, oldest first.
function lastNDays(n: number): string[] {
  const today = Date.UTC(
    new Date().getUTCFullYear(),
    new Date().getUTCMonth(),
    new Date().getUTCDate(),
  );
  return Array.from({ length: n }, (_, i) =>
    new Date(today - (n - 1 - i) * 86_400_000).toISOString().slice(0, 10),
  );
}

// For the sidebar: when did ANY check last run? Tells us if a checker is alive.
// (Newest check of each monitor via the index, then the max of those.)
export async function getLastCheckTime(): Promise<{ last: Date | null; asOf: number }> {
  const { id: userId } = await getCurrentUser();
  const [row] = await db.execute<{ at: Date | null }>(sql`
    select max(c.checked_at) as at
    from ${monitors} m
    cross join lateral (
      select checked_at from ${checks}
      where ${checks}.monitor_id = m.id
      order by checked_at desc
      limit 1
    ) c
    where m.user_id = ${userId}
  `);
  return { last: row?.at ? new Date(row.at) : null, asOf: Date.now() };
}
