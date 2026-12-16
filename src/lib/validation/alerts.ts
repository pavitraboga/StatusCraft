import "server-only";

import { z } from "zod";
import { isBlockedHost } from "@/lib/net-safety";

export const alertSettingsInput = z.object({
  // An unchecked checkbox/switch isn't sent at all, so "missing" = off.
  emailEnabled: z.literal("on").optional().transform((v) => v === "on"),

  webhookUrl: z
    .string()
    .trim()
    .max(2000, "That URL is too long")
    .transform((v) => (v === "" ? null : v))
    .pipe(
      z
        .url({
          // HTTPS only: the alert (and its signature) shouldn't travel in clear text.
          protocol: /^https$/,
          error: "Enter a full URL starting with https://",
        })
        .refine((u) => !isBlockedHost(new URL(u).hostname), {
          message: "Private and internal addresses can't receive webhooks",
        })
        .nullable(),
    ),
});

export type AlertSettingsInput = z.infer<typeof alertSettingsInput>;
