// Inserts the starting monitors. Safe to run more than once:
// a monitor whose URL already exists is skipped.
// Run with: npm run db:seed

import { closeDb, db } from "@/db";
import { monitors, type NewMonitor } from "@/db/schema";

const seedMonitors: NewMonitor[] = [
  {
    name: "Vyuha AI",
    url: "https://vyuha-ai-virid.vercel.app/",
    intervalSeconds: 60,
  },
  {
    name: "AccessHire",
    url: "https://access-hire-wine.vercel.app/",
    intervalSeconds: 60,
  },
  {
    name: "Absenta",
    url: "https://absenta.onrender.com/",
    intervalSeconds: 120,
    // Render's free tier puts apps to sleep. Waking up ("cold start") can
    // take 30-60s, so this monitor gets a longer timeout and slow threshold.
    timeoutMs: 60_000,
    degradedThresholdMs: 5_000,
  },
];

async function main() {
  const existing = new Set((await db.select({ url: monitors.url }).from(monitors)).map((m) => m.url));
  const toInsert = seedMonitors.filter((m) => !existing.has(m.url));

  if (toInsert.length === 0) {
    console.log("Nothing to seed: all monitors already exist.");
    return;
  }

  const inserted = await db.insert(monitors).values(toInsert).returning({ name: monitors.name });
  console.log(`Seeded ${inserted.length} monitor(s): ${inserted.map((m) => m.name).join(", ")}`);
}

main()
  .catch((err) => {
    console.error(err);
    process.exitCode = 1;
  })
  .finally(closeDb);
