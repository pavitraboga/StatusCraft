// Apply database migrations (the SQL files in /drizzle) in production.
// Locally you use `npm run db:migrate` (drizzle-kit). drizzle-kit is a dev
// tool, so the production image runs this small script instead, through
// drizzle-orm's built-in migrator. Same files, same bookkeeping table.
//
// Safe to run on every deploy: applied migrations are recorded in
// drizzle.__drizzle_migrations and skipped next time.

import { drizzle } from "drizzle-orm/postgres-js";
import { migrate } from "drizzle-orm/postgres-js/migrator";
import postgres from "postgres";

async function main() {
  const url = process.env.DATABASE_URL;
  if (!url) throw new Error("DATABASE_URL is not set");
  // max: 1 = one connection, so all migrations run in order on it.
  const client = postgres(url, { max: 1, onnotice: () => {} });
  try {
    await migrate(drizzle(client), { migrationsFolder: process.env.MIGRATIONS_DIR ?? "./drizzle" });
    console.log("Migrations up to date.");
  } finally {
    await client.end();
  }
}

main().catch((err) => {
  console.error("Migration failed:", err);
  process.exit(1);
});
