import { betterAuth } from "better-auth";
import { drizzleAdapter } from "better-auth/adapters/drizzle";
import { nextCookies } from "better-auth/next-js";
import { db } from "@/db";
import * as schema from "@/db/schema";

// The server-side auth "engine". It handles sign-up, sign-in, sign-out and
// sessions, and stores users/sessions in OUR Postgres via the Drizzle adapter.
// The browser talks to it through /api/auth/* (see app/api/auth/[...all]).
export const auth = betterAuth({
  database: drizzleAdapter(db, { provider: "pg", schema }),

  emailAndPassword: {
    enabled: true,
    minPasswordLength: 8,
    // Passwords are hashed (scrypt) before storage. We never see them.
  },

  session: {
    expiresIn: 60 * 60 * 24 * 30, // stay signed in for 30 days
    // Keep a signed copy of the session in a short-lived cookie, so most
    // requests don't need a database lookup to know who you are.
    cookieCache: { enabled: true, maxAge: 5 * 60 },
  },

  // Lets Server Actions set auth cookies. Must be the LAST plugin.
  plugins: [nextCookies()],
});
