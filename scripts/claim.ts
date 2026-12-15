// BACKFILL step of "expand -> backfill -> contract".
// Gives every monitor that has no owner (created before accounts existed)
// to the account you name. Safe to re-run: owned monitors are never touched.
// Run with: npm run db:claim -- you@example.com

import { isNull } from "drizzle-orm";
import { closeDb, db } from "@/db";
import { monitors } from "@/db/schema";
import { userFromArgs } from "./lib";

async function main() {
  const owner = await userFromArgs();
  const claimed = await db
    .update(monitors)
    .set({ userId: owner.id })
    .where(isNull(monitors.userId))
    .returning({ name: monitors.name });

  console.log(
    claimed.length
      ? `${owner.email} now owns: ${claimed.map((m) => m.name).join(", ")}`
      : "No ownerless monitors left. Nothing to claim.",
  );
}

main()
  .catch((err) => {
    console.error(err instanceof Error ? err.message : err);
    process.exitCode = 1;
  })
  .finally(closeDb);
