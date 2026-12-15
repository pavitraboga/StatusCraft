"use server";
// ^ Every export of this file is a SERVER ACTION: a function that runs on the
//   server but can be called from the browser (a form submit or a click).
//   Next.js turns each call into a POST request behind the scenes.
//
// Treat every action like a public API endpoint, because it IS one. Anyone
// can call it with any arguments. So each action:
//   1. finds out who's calling     (getCurrentUser, never trust an argument)
//   2. validates its input         (zod)
//   3. touches only rows that caller owns (WHERE user_id = caller)

import { and, count, eq, ne } from "drizzle-orm";
import { refresh } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";

import { db } from "@/db";
import { monitors } from "@/db/schema";
import { getCurrentUser } from "@/lib/session";
import { monitorInput, type MonitorInput } from "@/lib/validation/monitor";
import {
  MAX_MONITORS_PER_USER,
  type MonitorField,
  type MonitorFormState,
} from "@/lib/validation/monitor-options";

const FIELDS: MonitorField[] = [
  "name",
  "url",
  "intervalSeconds",
  "timeoutSeconds",
  "degradedThresholdMs",
];

function readForm(formData: FormData) {
  return Object.fromEntries(FIELDS.map((f) => [f, String(formData.get(f) ?? "")])) as Record<
    MonitorField,
    string
  >;
}

// Form units -> database columns.
function toColumns(d: MonitorInput) {
  return {
    name: d.name,
    url: d.url,
    intervalSeconds: d.intervalSeconds,
    timeoutMs: d.timeoutSeconds * 1000,
    degradedThresholdMs: d.degradedThresholdMs,
  };
}

const monitorId = z.uuid();

// ---------------------------------------------------------------------------

export async function createMonitor(
  _prev: MonitorFormState,
  formData: FormData,
): Promise<MonitorFormState> {
  const user = await getCurrentUser();
  const values = readForm(formData);

  const parsed = monitorInput.safeParse(values);
  if (!parsed.success) {
    // Hand the typed values back so the form doesn't empty itself.
    return { errors: z.flattenError(parsed.error).fieldErrors, values };
  }

  // Limit check. (Two simultaneous requests could both pass it and land at
  // 21 monitors. A small, harmless overshoot, so we accept it here.)
  const [{ total }] = await db
    .select({ total: count() })
    .from(monitors)
    .where(eq(monitors.userId, user.id));
  if (total >= MAX_MONITORS_PER_USER) {
    return {
      message: `You've reached the limit of ${MAX_MONITORS_PER_USER} monitors. Delete one to add another.`,
      values,
    };
  }

  const [duplicate] = await db
    .select({ id: monitors.id })
    .from(monitors)
    .where(and(eq(monitors.userId, user.id), eq(monitors.url, parsed.data.url)));
  if (duplicate) {
    return { errors: { url: ["You're already monitoring this URL"] }, values };
  }

  await db.insert(monitors).values({ ...toColumns(parsed.data), userId: user.id });

  // redirect() works by throwing a special error, so it must come LAST
  // (and never inside a try/catch, which would swallow it).
  redirect("/dashboard/monitors");
}

// Called as updateMonitor.bind(null, id): the id is fixed when the edit page
// renders, and the form supplies (prevState, formData) at submit time.
// A bound id is still just data from the browser, so we verify ownership.
export async function updateMonitor(
  id: string,
  _prev: MonitorFormState,
  formData: FormData,
): Promise<MonitorFormState> {
  const user = await getCurrentUser();
  const values = readForm(formData);
  if (!monitorId.safeParse(id).success) return { message: "Monitor not found.", values };

  const parsed = monitorInput.safeParse(values);
  if (!parsed.success) {
    return { errors: z.flattenError(parsed.error).fieldErrors, values };
  }

  const [duplicate] = await db
    .select({ id: monitors.id })
    .from(monitors)
    .where(
      and(
        eq(monitors.userId, user.id),
        eq(monitors.url, parsed.data.url),
        ne(monitors.id, id), // the monitor itself doesn't count
      ),
    );
  if (duplicate) {
    return { errors: { url: ["Another of your monitors already checks this URL"] }, values };
  }

  // The WHERE has BOTH conditions. With only "id = $1", anyone could edit
  // any monitor by sending its id: the classic IDOR vulnerability.
  const updated = await db
    .update(monitors)
    .set(toColumns(parsed.data))
    .where(and(eq(monitors.id, id), eq(monitors.userId, user.id)))
    .returning({ id: monitors.id });
  if (updated.length === 0) return { message: "Monitor not found.", values };

  redirect("/dashboard/monitors");
}

export async function deleteMonitor(id: string): Promise<void> {
  const user = await getCurrentUser();
  if (!monitorId.safeParse(id).success) return;

  // Its checks and incidents go too (ON DELETE CASCADE in the schema).
  await db.delete(monitors).where(and(eq(monitors.id, id), eq(monitors.userId, user.id)));
  refresh(); // re-render the current page so the row disappears
}

export async function setMonitorPaused(id: string, paused: boolean): Promise<void> {
  const user = await getCurrentUser();
  if (!monitorId.safeParse(id).success || typeof paused !== "boolean") return;

  await db
    .update(monitors)
    .set({ isPaused: paused })
    .where(and(eq(monitors.id, id), eq(monitors.userId, user.id)));
  refresh();
}
