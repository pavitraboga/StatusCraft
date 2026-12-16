"use server";
// Server Actions for the Alerts page. Each one: who's calling -> validate ->
// touch only their own row.

import { randomBytes } from "node:crypto";
import { and, eq, gt } from "drizzle-orm";
import { refresh } from "next/cache";
import { z } from "zod";

import { db } from "@/db";
import { alertDeliveries, alertSettings } from "@/db/schema";
import { channelsFor, type AlertChannel } from "@/lib/alerts/outbox";
import { enqueueDeliveriesSafely } from "@/lib/alerts/queue";
import { getCurrentUser } from "@/lib/session";
import { alertSettingsInput } from "@/lib/validation/alerts";
import type { AlertSettingsState, TestAlertState } from "@/lib/validation/alerts-options";

export async function saveAlertSettings(
  _prev: AlertSettingsState,
  formData: FormData,
): Promise<AlertSettingsState> {
  const user = await getCurrentUser();
  const values = {
    emailEnabled: formData.get("emailEnabled") === "on",
    webhookUrl: String(formData.get("webhookUrl") ?? ""),
  };
  const parsed = alertSettingsInput.safeParse({
    emailEnabled: formData.get("emailEnabled") ?? undefined,
    webhookUrl: values.webhookUrl,
  });
  if (!parsed.success) return { errors: z.flattenError(parsed.error).fieldErrors, values };

  // "Upsert": insert the row, or update it if this user already has one.
  // One statement, so two quick saves can't both try to insert.
  await db
    .insert(alertSettings)
    .values({ userId: user.id, ...parsed.data })
    .onConflictDoUpdate({ target: alertSettings.userId, set: parsed.data });

  refresh();
  return { saved: true, values };
}

export async function rotateWebhookSecret(): Promise<void> {
  const user = await getCurrentUser();
  await db
    .update(alertSettings)
    .set({ webhookSecret: `whsec_${randomBytes(24).toString("base64url")}` })
    .where(eq(alertSettings.userId, user.id));
  refresh();
}

const TEST_COOLDOWN_MS = 15_000;

// Used as a form action through useActionState, which also passes the
// previous state and the form data. This action needs neither.
export async function sendTestAlert(channel: AlertChannel): Promise<TestAlertState> {
  const user = await getCurrentUser();
  if (channel !== "email" && channel !== "webhook") return { message: "Unknown channel." };

  // A test isn't a real outage, so ignore "email off": the user just asked.
  // But the webhook must exist and be SAVED (we send to the stored URL).
  let target: string;
  if (channel === "email") {
    target = user.email;
  } else {
    const webhook = (await channelsFor(db, user.id)).find((c) => c.channel === "webhook");
    if (!webhook) return { message: "Save a webhook URL first." };
    target = webhook.target;
  }

  // A tiny rate limit, so the button can't be used to flood an inbox.
  const [recent] = await db
    .select({ id: alertDeliveries.id })
    .from(alertDeliveries)
    .where(
      and(
        eq(alertDeliveries.userId, user.id),
        eq(alertDeliveries.event, "test"),
        eq(alertDeliveries.channel, channel),
        gt(alertDeliveries.createdAt, new Date(Date.now() - TEST_COOLDOWN_MS)),
      ),
    )
    .limit(1);
  if (recent) return { message: "One test every 15 seconds. Check the history below." };

  // Same path as a real alert: outbox row -> queue -> worker.
  const [row] = await db
    .insert(alertDeliveries)
    .values({ userId: user.id, channel, event: "test", target })
    .returning({ id: alertDeliveries.id });
  await enqueueDeliveriesSafely([row.id]);

  refresh();
  return {
    ok: true,
    message:
      channel === "email" ? `Test email queued for ${user.email}.` : `Test webhook queued for ${target}.`,
  };
}
