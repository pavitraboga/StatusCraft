import "server-only";

import { and, asc, count, eq } from "drizzle-orm";
import { notFound } from "next/navigation";
import { z } from "zod";

import { db } from "@/db";
import { monitors, statusPageMonitors, statusPages } from "@/db/schema";
import { getCurrentUser } from "@/lib/session";

// The DASHBOARD side of status pages: only the signed-in user's own.
// (The public side, for visitors, is status-page-public.ts.)

export async function getMyStatusPages() {
  const user = await getCurrentUser();
  // LEFT JOIN so a page with zero monitors still shows up (count = 0).
  return db
    .select({
      id: statusPages.id,
      slug: statusPages.slug,
      title: statusPages.title,
      monitorCount: count(statusPageMonitors.monitorId),
    })
    .from(statusPages)
    .leftJoin(statusPageMonitors, eq(statusPageMonitors.statusPageId, statusPages.id))
    .where(eq(statusPages.userId, user.id))
    .groupBy(statusPages.id)
    .orderBy(asc(statusPages.createdAt));
}

export async function getMyStatusPage(id: string) {
  const user = await getCurrentUser();
  if (!z.uuid().safeParse(id).success) notFound();

  const [page] = await db
    .select()
    .from(statusPages)
    .where(and(eq(statusPages.id, id), eq(statusPages.userId, user.id)));
  if (!page) notFound();

  const chosen = await db
    .select({ monitorId: statusPageMonitors.monitorId })
    .from(statusPageMonitors)
    .where(eq(statusPageMonitors.statusPageId, page.id))
    .orderBy(asc(statusPageMonitors.position));
  return { ...page, monitorIds: chosen.map((c) => c.monitorId) };
}

/** The checkbox list in the form: all of my monitors. */
export async function getMyMonitorOptions() {
  const user = await getCurrentUser();
  return db
    .select({ id: monitors.id, name: monitors.name, url: monitors.url })
    .from(monitors)
    .where(eq(monitors.userId, user.id))
    .orderBy(asc(monitors.createdAt));
}
