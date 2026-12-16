// Checks every active monitor ONE time and records the results.
// A manual stand-in for the background worker we build in milestone 5.
// Run with: npm run check:once

import { eq } from "drizzle-orm";
import { closeDb, db } from "@/db";
import { monitors } from "@/db/schema";
import { closeAlertsQueue } from "@/lib/alerts/queue";
import { runCheck } from "@/lib/checker";

async function main() {
  const active = await db.select().from(monitors).where(eq(monitors.isPaused, false));
  console.log(`Checking ${active.length} monitor(s)...\n`);

  // Promise.all runs all checks at the same time instead of one after another.
  const results = await Promise.all(
    active.map(async (m) => ({ monitor: m, outcome: await runCheck(m) })),
  );

  for (const { monitor, outcome } of results) {
    const time = outcome.responseTimeMs === null ? "—" : `${outcome.responseTimeMs} ms`;
    const detail = outcome.error ? `  (${outcome.error})` : "";
    console.log(`${outcome.result.toUpperCase().padEnd(9)} ${time.padStart(8)}  ${monitor.name}${detail}`);
  }
}

main()
  .catch((err) => {
    console.error(err);
    process.exitCode = 1;
  })
  // Close every connection, or Node never exits. (runCheck may have opened
  // the alerts queue to hand over a "down" alert.)
  .finally(async () => {
    await closeAlertsQueue();
    await closeDb();
  });
