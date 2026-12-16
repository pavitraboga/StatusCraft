import "server-only";

import { and, asc, eq, sql } from "drizzle-orm";
import { cache } from "react";

import { db } from "@/db";
import { checks, incidents, monitors, statusPageMonitors, statusPages } from "@/db/schema";
import { cached, cacheKey } from "@/lib/cache";
import { lastNDays } from "@/lib/format";
import {
  PUBLIC_HISTORY_DAYS,
  PUBLIC_INCIDENT_DAYS,
  type DayStatus,
  type MonitorStatus,
  type OverallStatus,
  type PublicStatusPage,
} from "@/lib/types";
import { isValidSlug } from "@/lib/validation/status-page-options";

// ---------------------------------------------------------------------------
// The PUBLIC read path. No login: anyone on the internet can call this, so
//   - it returns only the visitor-safe shape (see PublicStatusPage),
//   - it goes through the Redis cache, so traffic doesn't reach Postgres,
//   - it never trusts the URL: a slug that can't exist is rejected first.
// ---------------------------------------------------------------------------

export const STATUS_TTL_SECONDS = 30;
const NOT_FOUND_TTL_SECONDS = 10;

export const statusPageCacheKey = (slug: string) => cacheKey("status", slug);

/** Cached payload + whether it came from Redis (the JSON API reports it). */
export async function getPublicStatusPage(slug: string) {
  // Invalid slugs never touch Redis or Postgres: otherwise anyone could fill
  // Redis with junk keys by requesting /s/<random> a million times.
  if (!isValidSlug(slug)) return { value: null, hit: false };
  return cached(
    statusPageCacheKey(slug),
    // Cache "not found" too (so scanning random slugs stays cheap), but only
    // briefly, so a newly created page shows up within seconds.
    (value) => (value ? STATUS_TTL_SECONDS : NOT_FOUND_TTL_SECONDS),
    () => loadPublicStatusPage(slug),
  );
}

// The page and its generateMetadata both need the data in the same request.
// React's cache() runs it once per request and shares the result.
export const getStatusPageForRender = cache(
  async (slug: string) => (await getPublicStatusPage(slug)).value,
);

async function loadPublicStatusPage(slug: string): Promise<PublicStatusPage | null> {
  const [page] = await db.select().from(statusPages).where(eq(statusPages.slug, slug));
  if (!page) return null;

  // The page's monitors, in their chosen order. The join ALSO requires the
  // monitor to belong to the page's owner: even if a bad row ever got into
  // the join table, nobody else's monitor could appear on this page.
  const rows = await db
    .select({ id: monitors.id, name: monitors.name, isPaused: monitors.isPaused })
    .from(statusPageMonitors)
    .innerJoin(
      monitors,
      and(eq(monitors.id, statusPageMonitors.monitorId), eq(monitors.userId, page.userId)),
    )
    .where(eq(statusPageMonitors.statusPageId, page.id))
    .orderBy(asc(statusPageMonitors.position), asc(monitors.name));

  const base = { title: page.title, description: page.description, generatedAt: Date.now() };
  if (rows.length === 0) return { ...base, overall: "unknown", monitors: [], incidents: [] };

  // "(id1, id2, ...)" as bound parameters, for the IN clauses below.
  const ids = sql.join(
    rows.map((r) => sql`${r.id}::uuid`),
    sql`, `,
  );

  const [latestRows, dailyRows, uptimeRows, incidentRows] = await Promise.all([
    db.execute<{ monitor_id: string; result: "up" | "degraded" | "down" }>(sql`
      select m.id as monitor_id, c.result
      from ${monitors} m
      cross join lateral (
        select result from ${checks}
        where ${checks}.monitor_id = m.id
        order by checked_at desc
        limit 1
      ) c
      where m.id in (${ids})
    `),
    db.execute<{ monitor_id: string; day: string; any_down: boolean; any_degraded: boolean }>(sql`
      select monitor_id,
             to_char(date_trunc('day', checked_at at time zone 'UTC'), 'YYYY-MM-DD') as day,
             bool_or(result = 'down') as any_down,
             bool_or(result = 'degraded') as any_degraded
      from ${checks}
      where monitor_id in (${ids})
        and checked_at >= now() - make_interval(days => ${PUBLIC_HISTORY_DAYS})
      group by 1, 2
    `),
    db.execute<{ monitor_id: string; uptime: number }>(sql`
      select monitor_id,
             100.0 * count(*) filter (where result <> 'down') / count(*) as uptime
      from ${checks}
      where monitor_id in (${ids})
        and checked_at >= now() - make_interval(days => ${PUBLIC_HISTORY_DAYS})
      group by monitor_id
    `),
    db.execute<{ monitor_id: string; started_at: string; resolved_at: string | null }>(sql`
      select monitor_id, started_at, resolved_at
      from ${incidents}
      where monitor_id in (${ids})
        and (resolved_at is null
             or started_at >= now() - make_interval(days => ${PUBLIC_INCIDENT_DAYS}))
      order by started_at desc
      limit 30
    `),
  ]);

  const latestBy = new Map(latestRows.map((r) => [r.monitor_id, r.result]));
  const uptimeBy = new Map(uptimeRows.map((r) => [r.monitor_id, Number(r.uptime)]));
  const dayBy = new Map<string, DayStatus>();
  for (const r of dailyRows) {
    dayBy.set(`${r.monitor_id}:${r.day}`, r.any_down ? "down" : r.any_degraded ? "degraded" : "up");
  }
  const days = lastNDays(PUBLIC_HISTORY_DAYS);
  const nameBy = new Map(rows.map((r) => [r.id, r.name]));

  const list = rows.map((m) => {
    const status: MonitorStatus = m.isPaused ? "paused" : (latestBy.get(m.id) ?? "pending");
    return {
      name: m.name,
      status,
      uptime: uptimeBy.get(m.id) ?? null,
      history: days.map((d) => dayBy.get(`${m.id}:${d}`) ?? "nodata"),
    };
  });

  return {
    ...base,
    overall: overallOf(list.map((m) => m.status)),
    monitors: list,
    incidents: incidentRows.map((i) => ({
      monitorName: nameBy.get(i.monitor_id) ?? "",
      startedAt: new Date(i.started_at).getTime(),
      resolvedAt: i.resolved_at ? new Date(i.resolved_at).getTime() : null,
    })),
  };
}

// One word for the whole page. Paused and not-yet-checked monitors don't count.
function overallOf(statuses: MonitorStatus[]): OverallStatus {
  const live = statuses.filter((s) => s === "up" || s === "degraded" || s === "down");
  if (live.length === 0) return "unknown";
  const down = live.filter((s) => s === "down").length;
  if (down === live.length) return "major";
  if (down > 0) return "partial";
  if (live.includes("degraded")) return "degraded";
  return "up";
}
