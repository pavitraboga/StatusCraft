import { randomBytes } from "node:crypto";
import { sql } from "drizzle-orm";
import {
  bigint,
  boolean,
  index,
  integer,
  pgEnum,
  pgTable,
  primaryKey,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";
import { user } from "./auth-schema";

// Re-export so drizzle-kit and Better Auth see every table through this file.
export * from "./auth-schema";

// This file IS the database design. drizzle-kit reads it and generates SQL
// migrations (in /drizzle). TypeScript types for every row come from here too.
//
// Column names are written in camelCase here and stored as snake_case in
// Postgres (e.g. intervalSeconds -> interval_seconds), because we set
// casing: "snake_case" in drizzle.config.ts and src/db/index.ts.

// A Postgres enum: the database itself rejects any value not in this list.
export const checkResult = pgEnum("check_result", ["up", "degraded", "down"]);

// ---------------------------------------------------------------------------
// monitors: WHAT to check. One row per website/API endpoint.
// ---------------------------------------------------------------------------
export const monitors = pgTable(
  "monitors",
  {
    // UUIDs instead of 1,2,3: they're unguessable in URLs (/monitors/<id>)
    // and can be generated anywhere without asking the database.
    id: uuid().primaryKey().defaultRandom(),
    // The owner. Deleting a user deletes their monitors (and, through the
    // cascade on checks/incidents, everything under them).
    //
    // Added with the "expand -> backfill -> contract" pattern, because
    // monitors created before accounts existed had no owner:
    //   1. expand:   add the column as nullable    (migration 0001)
    //   2. backfill: give old rows an owner         (npm run db:claim)
    //   3. contract: make it NOT NULL               (migration 0002)
    userId: text()
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    name: text().notNull(),
    url: text().notNull(),
    method: text().notNull().default("GET"),
    intervalSeconds: integer().notNull().default(60),
    timeoutMs: integer().notNull().default(10_000),
    // Answered, but slower than this = "degraded" instead of "up".
    degradedThresholdMs: integer().notNull().default(1_500),
    isPaused: boolean().notNull().default(false),
    // Always store timestamps WITH time zone. Postgres keeps them in UTC.
    createdAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp({ withTimezone: true })
      .notNull()
      .defaultNow()
      .$onUpdate(() => new Date()),
  },
  // Every dashboard query is "monitors WHERE user_id = me".
  (t) => [index("monitors_user_id_idx").on(t.userId)],
);

// ---------------------------------------------------------------------------
// checks: WHAT HAPPENED each time we pinged a monitor.
// This is the big table: 1 monitor every 60s = 1,440 rows/day = ~525k/year.
// With 1,000 monitors that's half a billion rows a year, so design for it.
// ---------------------------------------------------------------------------
export const checks = pgTable(
  "checks",
  {
    // bigint identity, not uuid: smaller (8 vs 16 bytes) and naturally ordered,
    // which matters for a table this large. Nobody sees these ids.
    id: bigint({ mode: "number" }).primaryKey().generatedAlwaysAsIdentity(),
    monitorId: uuid()
      .notNull()
      // Delete a monitor and its checks go with it.
      .references(() => monitors.id, { onDelete: "cascade" }),
    checkedAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
    result: checkResult().notNull(),
    statusCode: integer(), // null when we never got a response (DNS, timeout...)
    responseTimeMs: integer(),
    error: text(),
  },
  (t) => [
    // Almost every query is "checks for monitor X, newest first".
    // This index makes that instant even with millions of rows.
    index("checks_monitor_time_idx").on(t.monitorId, t.checkedAt.desc()),
  ],
);

// ---------------------------------------------------------------------------
// incidents: a period during which a monitor was DOWN (an outage).
// Opened on the first down check, resolved on the first answer after it.
// Slow ("degraded") checks don't open incidents; the chart shows those.
// ---------------------------------------------------------------------------
export const incidents = pgTable(
  "incidents",
  {
    id: uuid().primaryKey().defaultRandom(),
    monitorId: uuid()
      .notNull()
      .references(() => monitors.id, { onDelete: "cascade" }),
    startedAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
    resolvedAt: timestamp({ withTimezone: true }), // null = still ongoing
    cause: text().notNull(),
  },
  (t) => [
    index("incidents_monitor_time_idx").on(t.monitorId, t.startedAt.desc()),
    // A "partial unique index": at most ONE open incident per monitor.
    // Even if two workers race each other, the database refuses a duplicate.
    uniqueIndex("incidents_one_open_per_monitor")
      .on(t.monitorId)
      .where(sql`${t.resolvedAt} is null`),
  ],
);

// ---------------------------------------------------------------------------
// status_pages: a PUBLIC page (/s/<slug>) showing some of a user's monitors.
// ---------------------------------------------------------------------------
export const statusPages = pgTable(
  "status_pages",
  {
    id: uuid().primaryKey().defaultRandom(),
    userId: text()
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    // The public address. Unique across ALL users: there's only one /s/acme.
    slug: text().notNull(),
    title: text().notNull(),
    description: text(),
    createdAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp({ withTimezone: true })
      .notNull()
      .defaultNow()
      .$onUpdate(() => new Date()),
  },
  (t) => [
    // The unique index is what really guarantees "one page per slug". Checking
    // first in code isn't enough: two people could claim the same slug at once.
    uniqueIndex("status_pages_slug_idx").on(t.slug),
    index("status_pages_user_id_idx").on(t.userId),
  ],
);

// ---------------------------------------------------------------------------
// status_page_monitors: WHICH monitors appear on WHICH page, in what order.
// A "join table": one page shows many monitors, and one monitor can appear
// on many pages (a many-to-many relationship).
// ---------------------------------------------------------------------------
export const statusPageMonitors = pgTable(
  "status_page_monitors",
  {
    statusPageId: uuid()
      .notNull()
      .references(() => statusPages.id, { onDelete: "cascade" }),
    monitorId: uuid()
      .notNull()
      .references(() => monitors.id, { onDelete: "cascade" }),
    position: integer().notNull().default(0),
  },
  (t) => [
    // A composite primary key: the PAIR is unique, so a monitor can't be
    // added to the same page twice.
    primaryKey({ columns: [t.statusPageId, t.monitorId] }),
    index("status_page_monitors_monitor_idx").on(t.monitorId),
  ],
);

// ---------------------------------------------------------------------------
// alert_settings: HOW a user wants to hear about outages. One row per user.
// No row yet = the defaults: email on, no webhook.
// ---------------------------------------------------------------------------
export const alertSettings = pgTable("alert_settings", {
  // The user id IS the primary key: that's what makes it "one row per user".
  userId: text()
    .primaryKey()
    .references(() => user.id, { onDelete: "cascade" }),
  emailEnabled: boolean().notNull().default(true),
  webhookUrl: text(), // null = no webhook
  // Signs every webhook (HMAC), so the receiver can prove it came from us.
  // $defaultFn runs in OUR code on insert, not in Postgres.
  webhookSecret: text()
    .notNull()
    .$defaultFn(() => `whsec_${randomBytes(24).toString("base64url")}`),
  updatedAt: timestamp({ withTimezone: true })
    .notNull()
    .defaultNow()
    .$onUpdate(() => new Date()),
});

export const alertChannel = pgEnum("alert_channel", ["email", "webhook"]);
export const alertEvent = pgEnum("alert_event", ["down", "recovered", "test"]);
export const deliveryStatus = pgEnum("delivery_status", ["pending", "sent", "failed"]);

// ---------------------------------------------------------------------------
// alert_deliveries: one row per message we owe someone ("email Jo that the
// API went down"). It's both the history you see on the Alerts page AND the
// "outbox": the row is written in the same transaction that opens the
// incident, so an alert can't get lost even if Redis is down at that moment.
// ---------------------------------------------------------------------------
export const alertDeliveries = pgTable(
  "alert_deliveries",
  {
    id: uuid().primaryKey().defaultRandom(),
    userId: text()
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    // Both null for a test alert (no monitor or incident behind it).
    monitorId: uuid().references(() => monitors.id, { onDelete: "cascade" }),
    incidentId: uuid().references(() => incidents.id, { onDelete: "cascade" }),
    channel: alertChannel().notNull(),
    event: alertEvent().notNull(),
    // What to show in the history: the email address, or the webhook's host.
    // Never the full webhook URL: for Slack/Discord the URL IS the password.
    target: text().notNull(),
    status: deliveryStatus().notNull().default("pending"),
    attempts: integer().notNull().default(0),
    lastError: text(),
    createdAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
    sentAt: timestamp({ withTimezone: true }),
  },
  (t) => [
    index("alert_deliveries_user_time_idx").on(t.userId, t.createdAt.desc()),
    // Idempotency: one "down" email per incident, however many times a
    // worker retries. (Postgres treats NULLs as distinct, so test alerts,
    // which have no incident, aren't limited by this.)
    uniqueIndex("alert_deliveries_once_idx").on(t.incidentId, t.channel, t.event),
    // The sweep looks for stuck "pending" rows. A partial index stays tiny,
    // because almost every row is "sent".
    index("alert_deliveries_pending_idx")
      .on(t.createdAt)
      .where(sql`${t.status} = 'pending'`),
  ],
);

// Row types inferred from the tables, for use anywhere in the app.
export type MonitorRow = typeof monitors.$inferSelect;
export type NewMonitor = typeof monitors.$inferInsert;
export type CheckRow = typeof checks.$inferSelect;
export type StatusPageRow = typeof statusPages.$inferSelect;
export type AlertDeliveryRow = typeof alertDeliveries.$inferSelect;
