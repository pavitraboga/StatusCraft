import "server-only";

import { desc, eq } from "drizzle-orm";
import { db } from "@/db";
import { alertDeliveries, alertSettings, monitors } from "@/db/schema";
import { getCurrentUser } from "@/lib/session";

/** The signed-in user's alert settings, with the defaults filled in. */
export async function getMyAlertSettings() {
  const user = await getCurrentUser();
  const [row] = await db
    .select()
    .from(alertSettings)
    .where(eq(alertSettings.userId, user.id));
  return {
    email: user.email,
    emailEnabled: row?.emailEnabled ?? true,
    webhookUrl: row?.webhookUrl ?? "",
    // Only exists once settings were saved. Shown so you can verify signatures.
    webhookSecret: row?.webhookSecret ?? null,
  };
}

export type DeliveryView = {
  id: string;
  createdAt: number;
  sentAt: number | null;
  event: "down" | "recovered" | "test";
  channel: "email" | "webhook";
  target: string;
  status: "pending" | "sent" | "failed";
  attempts: number;
  lastError: string | null;
  monitorName: string | null;
};

/** The most recent alerts this user was sent, newest first. */
export async function getMyRecentDeliveries(limit = 25): Promise<DeliveryView[]> {
  const user = await getCurrentUser();
  const rows = await db
    .select({
      id: alertDeliveries.id,
      createdAt: alertDeliveries.createdAt,
      sentAt: alertDeliveries.sentAt,
      event: alertDeliveries.event,
      channel: alertDeliveries.channel,
      target: alertDeliveries.target,
      status: alertDeliveries.status,
      attempts: alertDeliveries.attempts,
      lastError: alertDeliveries.lastError,
      monitorName: monitors.name,
    })
    .from(alertDeliveries)
    .leftJoin(monitors, eq(monitors.id, alertDeliveries.monitorId))
    .where(eq(alertDeliveries.userId, user.id))
    .orderBy(desc(alertDeliveries.createdAt))
    .limit(limit);
  return rows.map((r) => ({
    ...r,
    createdAt: r.createdAt.getTime(),
    sentAt: r.sentAt?.getTime() ?? null,
  }));
}
