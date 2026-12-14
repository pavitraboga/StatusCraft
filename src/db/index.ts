import { drizzle } from "drizzle-orm/postgres-js";
import postgres from "postgres";
import * as schema from "./schema";

const url = process.env.DATABASE_URL;
if (!url) {
  throw new Error("DATABASE_URL is not set. Copy .env.example to .env.local.");
}

// In development, Next.js re-runs modules on every save (hot reload).
// Without this, each save would open a NEW connection pool and Postgres
// would soon run out of connections. So we keep one pool on globalThis.
const globalForDb = globalThis as unknown as { pgClient?: ReturnType<typeof postgres> };

const client = globalForDb.pgClient ?? postgres(url, { max: 10 });
if (process.env.NODE_ENV !== "production") globalForDb.pgClient = client;

export const db = drizzle(client, { schema, casing: "snake_case" });

// Scripts (seed, check-once) must close the pool, or Node never exits.
export const closeDb = () => client.end();
