import { sql } from "drizzle-orm";
import {
  bigint,
  boolean,
  index,
  integer,
  pgEnum,
  pgTable,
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

// Row types inferred from the tables, for use anywhere in the app.
export type MonitorRow = typeof monitors.$inferSelect;
export type NewMonitor = typeof monitors.$inferInsert;
export type CheckRow = typeof checks.$inferSelect;
