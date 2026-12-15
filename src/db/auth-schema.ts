import { boolean, index, pgTable, text, timestamp } from "drizzle-orm/pg-core";

// Tables required by Better Auth (generated with @better-auth/cli, then
// adjusted to store timestamps WITH time zone like the rest of our schema).
// Better Auth creates ids itself as random strings, hence text, not uuid.

const timestamps = {
  createdAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp({ withTimezone: true })
    .notNull()
    .defaultNow()
    .$onUpdate(() => new Date()),
};

// Who someone is.
export const user = pgTable("user", {
  id: text().primaryKey(),
  name: text().notNull(),
  email: text().notNull().unique(),
  emailVerified: boolean().notNull().default(false),
  image: text(),
  ...timestamps,
});

// One row per signed-in browser. The cookie holds `token`; deleting the
// row signs that browser out (that's how "sign out everywhere" works).
export const session = pgTable(
  "session",
  {
    id: text().primaryKey(),
    expiresAt: timestamp({ withTimezone: true }).notNull(),
    token: text().notNull().unique(),
    ipAddress: text(),
    userAgent: text(),
    userId: text()
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    ...timestamps,
  },
  (t) => [index("session_user_id_idx").on(t.userId)],
);

// HOW someone signs in. Email+password is one account row (providerId
// "credential", with the hashed password). Adding "Sign in with GitHub"
// later just adds another account row for the same user.
export const account = pgTable(
  "account",
  {
    id: text().primaryKey(),
    accountId: text().notNull(),
    providerId: text().notNull(),
    userId: text()
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    accessToken: text(),
    refreshToken: text(),
    idToken: text(),
    accessTokenExpiresAt: timestamp({ withTimezone: true }),
    refreshTokenExpiresAt: timestamp({ withTimezone: true }),
    scope: text(),
    password: text(), // a scrypt HASH, never the real password
    ...timestamps,
  },
  (t) => [index("account_user_id_idx").on(t.userId)],
);

// Short-lived tokens: email verification links, password reset links.
export const verification = pgTable(
  "verification",
  {
    id: text().primaryKey(),
    identifier: text().notNull(),
    value: text().notNull(),
    expiresAt: timestamp({ withTimezone: true }).notNull(),
    ...timestamps,
  },
  (t) => [index("verification_identifier_idx").on(t.identifier)],
);
