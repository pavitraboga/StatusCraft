"use server";
// Server Actions for status pages. Same rules as the monitor actions:
// who's calling -> validate -> touch only their own rows.
// New here: the cache. After every change we delete the page's cached copy
// in Redis, so visitors see the change now instead of up to 30s later.

import { and, count, eq, inArray } from "drizzle-orm";
import { refresh } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";

import { db } from "@/db";
import { monitors, statusPageMonitors, statusPages } from "@/db/schema";
import { invalidate } from "@/lib/cache";
import { statusPageCacheKey } from "@/lib/queries/status-page-public";
import { getCurrentUser } from "@/lib/session";
import { statusPageInput, type StatusPageInput } from "@/lib/validation/status-page";
import {
  MAX_STATUS_PAGES_PER_USER,
  type StatusPageFormState,
  type StatusPageFormValues,
} from "@/lib/validation/status-page-options";

function readForm(formData: FormData): StatusPageFormValues {
  return {
    title: String(formData.get("title") ?? ""),
    slug: String(formData.get("slug") ?? ""),
    description: String(formData.get("description") ?? ""),
    // A group of checkboxes with the same name arrives as several values.
    monitorIds: formData.getAll("monitorIds").map(String),
  };
}

const SLUG_TAKEN = { errors: { slug: ["That address is already taken"] } };

// Postgres error 23505 = "unique_violation": the slug index refused a
// duplicate. Drizzle wraps driver errors, so look at the cause too.
function isUniqueViolation(err: unknown) {
  const e = err as { code?: string; cause?: { code?: string } };
  return e?.code === "23505" || e?.cause?.code === "23505";
}

/**
 * The monitor ids come from checkboxes, i.e. from the browser, so anyone
 * could send someone else's monitor id. Keep only ids this user owns, and
 * reject the request if any were dropped.
 */
async function ownsAllMonitors(userId: string, ids: string[]) {
  const owned = await db
    .select({ id: monitors.id })
    .from(monitors)
    .where(and(eq(monitors.userId, userId), inArray(monitors.id, ids)));
  return owned.length === new Set(ids).size;
}

async function writeMonitorList(
  tx: Parameters<Parameters<typeof db.transaction>[0]>[0],
  pageId: string,
  ids: string[],
) {
  // Simplest correct way to "set" a list: delete the old rows, insert the new.
  // Inside a transaction, so nobody ever sees the page with no monitors.
  await tx.delete(statusPageMonitors).where(eq(statusPageMonitors.statusPageId, pageId));
  await tx
    .insert(statusPageMonitors)
    .values([...new Set(ids)].map((monitorId, position) => ({ statusPageId: pageId, monitorId, position })));
}

function parse(values: StatusPageFormValues) {
  return statusPageInput.safeParse(values);
}

// ---------------------------------------------------------------------------

export async function createStatusPage(
  _prev: StatusPageFormState,
  formData: FormData,
): Promise<StatusPageFormState> {
  const user = await getCurrentUser();
  const values = readForm(formData);
  const parsed = parse(values);
  if (!parsed.success) return { errors: z.flattenError(parsed.error).fieldErrors, values };
  const data: StatusPageInput = parsed.data;

  const [{ total }] = await db
    .select({ total: count() })
    .from(statusPages)
    .where(eq(statusPages.userId, user.id));
  if (total >= MAX_STATUS_PAGES_PER_USER) {
    return { message: `You can have up to ${MAX_STATUS_PAGES_PER_USER} status pages.`, values };
  }
  if (!(await ownsAllMonitors(user.id, data.monitorIds))) {
    return { errors: { monitorIds: ["Pick monitors from your own list"] }, values };
  }

  try {
    await db.transaction(async (tx) => {
      const [page] = await tx
        .insert(statusPages)
        .values({ userId: user.id, slug: data.slug, title: data.title, description: data.description })
        .returning({ id: statusPages.id });
      await writeMonitorList(tx, page.id, data.monitorIds);
    });
  } catch (err) {
    if (isUniqueViolation(err)) return { ...SLUG_TAKEN, values };
    throw err;
  }

  // A visitor may have hit this address before it existed, which cached
  // "not found" for a few seconds. Clear it so the page shows up at once.
  await invalidate(statusPageCacheKey(data.slug));
  redirect("/dashboard/status-pages");
}

export async function updateStatusPage(
  id: string,
  _prev: StatusPageFormState,
  formData: FormData,
): Promise<StatusPageFormState> {
  const user = await getCurrentUser();
  const values = readForm(formData);
  if (!z.uuid().safeParse(id).success) return { message: "Status page not found.", values };
  const parsed = parse(values);
  if (!parsed.success) return { errors: z.flattenError(parsed.error).fieldErrors, values };
  const data = parsed.data;

  if (!(await ownsAllMonitors(user.id, data.monitorIds))) {
    return { errors: { monitorIds: ["Pick monitors from your own list"] }, values };
  }

  let oldSlug: string | undefined;
  try {
    oldSlug = await db.transaction(async (tx) => {
      // Read the current slug (to clear its cache entry) AND check ownership.
      const [current] = await tx
        .select({ slug: statusPages.slug })
        .from(statusPages)
        .where(and(eq(statusPages.id, id), eq(statusPages.userId, user.id)));
      if (!current) return undefined;
      await tx
        .update(statusPages)
        .set({ slug: data.slug, title: data.title, description: data.description })
        .where(and(eq(statusPages.id, id), eq(statusPages.userId, user.id)));
      await writeMonitorList(tx, id, data.monitorIds);
      return current.slug;
    });
  } catch (err) {
    if (isUniqueViolation(err)) return { ...SLUG_TAKEN, values };
    throw err;
  }
  if (oldSlug === undefined) return { message: "Status page not found.", values };

  // Clear both addresses: the old one (if the slug changed) must stop
  // showing the page, and the new one must not serve a cached "not found".
  await invalidate(statusPageCacheKey(oldSlug), statusPageCacheKey(data.slug));
  redirect("/dashboard/status-pages");
}

export async function deleteStatusPage(id: string): Promise<void> {
  const user = await getCurrentUser();
  if (!z.uuid().safeParse(id).success) return;

  const deleted = await db
    .delete(statusPages)
    .where(and(eq(statusPages.id, id), eq(statusPages.userId, user.id)))
    .returning({ slug: statusPages.slug });
  if (deleted.length > 0) await invalidate(statusPageCacheKey(deleted[0].slug));
  refresh();
}
