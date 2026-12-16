// Step 1 of an alert: decide WHO gets told and HOW, and write it down.
// Runs inside the check's transaction (see runCheck in checker.ts).

import { eq } from "drizzle-orm";
import type { db } from "@/db";
import { alertDeliveries, alertSettings, user, type MonitorRow } from "@/db/schema";

export type AlertChannel = "email" | "webhook";
export type AlertEvent = "down" | "recovered" | "test";

// Works with both `db` and a transaction `tx`.
type Tx = Parameters<Parameters<typeof db.transaction>[0]>[0];
type Executor = Pick<Tx, "select" | "insert">;

/** "hooks.slack.com". Shown in the history instead of the secret URL. */
export function webhookHost(url: string) {
  try {
    return new URL(url).host;
  } catch {
    return "webhook";
  }
}

/** The user's alert channels right now. No settings row = email on, no webhook. */
export async function channelsFor(executor: Executor, userId: string) {
  const [row] = await executor
    .select({
      email: user.email,
      emailEnabled: alertSettings.emailEnabled,
      webhookUrl: alertSettings.webhookUrl,
    })
    .from(user)
    // LEFT join: keep the user even when they have no alert_settings row.
    .leftJoin(alertSettings, eq(alertSettings.userId, user.id))
    .where(eq(user.id, userId));
  if (!row) return [];

  const channels: { channel: AlertChannel; target: string }[] = [];
  if (row.emailEnabled ?? true) channels.push({ channel: "email", target: row.email });
  if (row.webhookUrl) channels.push({ channel: "webhook", target: webhookHost(row.webhookUrl) });
  return channels;
}

/** Write one "pending" delivery per channel. Returns their ids to queue. */
export async function createDeliveries(
  tx: Executor,
  monitor: Pick<MonitorRow, "id" | "userId">,
  incidentId: string,
  event: Exclude<AlertEvent, "test">,
): Promise<string[]> {
  const channels = await channelsFor(tx, monitor.userId);
  if (channels.length === 0) return [];
  const rows = await tx
    .insert(alertDeliveries)
    .values(
      channels.map((c) => ({ userId: monitor.userId, monitorId: monitor.id, incidentId, event, ...c })),
    )
    // The unique index (incident, channel, event) makes this a no-op if the
    // same alert was already written: idempotency, enforced by Postgres.
    .onConflictDoNothing()
    .returning({ id: alertDeliveries.id });
  return rows.map((r) => r.id);
}
