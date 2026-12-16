import "server-only";

import { z } from "zod";
import { MAX_MONITORS_PER_USER } from "./monitor-options";
import { SLUG_MAX, SLUG_MIN, SLUG_PATTERN } from "./status-page-options";

// Addresses that would be confusing or could look official.
const RESERVED = new Set([
  "admin", "api", "app", "dashboard", "help", "login", "logout", "new", "settings",
  "signup", "status", "statuscraft", "support", "www",
]);

export const statusPageInput = z.object({
  title: z.string().trim().min(1, "Give the page a title").max(80, "Keep it under 80 characters"),
  slug: z
    .string()
    .trim()
    .toLowerCase()
    .min(SLUG_MIN, `At least ${SLUG_MIN} characters`)
    .max(SLUG_MAX, `At most ${SLUG_MAX} characters`)
    .regex(SLUG_PATTERN, "Use lowercase letters, numbers and single hyphens")
    .refine((s) => !RESERVED.has(s), "That address is reserved"),
  description: z
    .string()
    .trim()
    .max(280, "Keep it under 280 characters")
    .transform((s) => s || null), // empty -> null in the database
  monitorIds: z
    .array(z.uuid())
    .min(1, "Pick at least one monitor to show")
    .max(MAX_MONITORS_PER_USER),
});

export type StatusPageInput = z.infer<typeof statusPageInput>;
