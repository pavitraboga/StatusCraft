import "server-only";

import { z } from "zod";
import { isBlockedHost } from "@/lib/net-safety";
import { INTERVAL_OPTIONS, type MonitorField } from "./monitor-options";

// The single source of truth for "what is a valid monitor?".
// Runs on the SERVER inside the Server Actions. Browser checks (required,
// type="url") are only a convenience; anyone can bypass them with curl.
export const monitorInput = z
  .object({
    name: z.string().trim().min(1, "Give it a name").max(80, "Keep it under 80 characters"),

    url: z
      .string()
      .trim()
      .pipe(
        z.url({
          protocol: /^https?$/,
          error: "Enter a full URL starting with http:// or https://",
        }),
      )
      .refine((u) => !isBlockedHost(new URL(u).hostname), {
        message: "Private and internal addresses can't be monitored",
      }),

    // Form fields always arrive as strings; z.coerce converts "60" -> 60.
    intervalSeconds: z.coerce
      .number()
      .refine((n) => INTERVAL_OPTIONS.some((o) => Number(o.value) === n), "Pick an interval"),

    timeoutSeconds: z.coerce
      .number("Enter a number")
      .int("Whole seconds only")
      .min(1, "At least 1 second")
      .max(60, "At most 60 seconds"),

    degradedThresholdMs: z.coerce
      .number("Enter a number")
      .int("Whole milliseconds only")
      .min(100, "At least 100 ms")
      .max(30_000, "At most 30,000 ms"),
  })
  // Rules that involve TWO fields go here, after each field passed on its own.
  .refine((m) => m.degradedThresholdMs < m.timeoutSeconds * 1000, {
    message: "Must be shorter than the timeout",
    path: ["degradedThresholdMs"], // show the error under this field
  });

export type MonitorInput = z.infer<typeof monitorInput>;

// Compile-time check that the field names in monitor-options.ts match this schema.
// If you add a field here and forget it there, this line stops compiling.
const _fieldsMatch: Record<keyof MonitorInput, true> = {
  name: true,
  url: true,
  intervalSeconds: true,
  timeoutSeconds: true,
  degradedThresholdMs: true,
} satisfies Record<MonitorField, true>;
void _fieldsMatch;
