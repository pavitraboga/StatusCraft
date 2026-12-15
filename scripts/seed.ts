// Inserts the starter monitors for one account. Safe to run more than once:
// a URL that account already monitors is skipped.
// Run with: npm run db:seed -- you@example.com

import { eq } from "drizzle-orm";
import { closeDb, db } from "@/db";
import { monitors, type NewMonitor } from "@/db/schema";
import { userFromArgs } from "./lib";

const seedMonitors: Omit<NewMonitor, "userId">[] = [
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
    name: "Conexion",
    url: "https://conexion.in/",
    intervalSeconds: 60,
  },
  {
    name: "Coderoster",
    url: "https://coderoster.in/",
    intervalSeconds: 60,
  },
  {
    name: "ChauhanLOL",
    url: "https://chauhan.lol/",
    intervalSeconds: 60,
    // Answered in ~8s when first tested: more lenient limits than the
    // defaults (10s timeout, slow after 1.5s), or it would look broken.
    timeoutMs: 30_000,
    degradedThresholdMs: 10_000,
  },
  {
    name: "Socman",
    url: "https://socman.ethiccode.in/",
    intervalSeconds: 60,
  },
  {
    name: "Kriya",
    url: "https://kriya.ethiccode.in/",
    intervalSeconds: 120,
    // Answered in ~6s when first tested, so same lenient limits.
    timeoutMs: 30_000,
    degradedThresholdMs: 10_000,
  },
  {
    name: "Inloop",
    url: "https://inloop.ethiccode.in/",
    intervalSeconds: 60,
  },
  {
    name: "Riftline",
    url: "https://riftline.ethiccode.in/",
    intervalSeconds: 60,
  },
  {
    name: "Tandem (staging)",
    url: "https://tandem-staging.ethiccode.in/",
    intervalSeconds: 120,
  },
];

async function main() {
  const owner = await userFromArgs();
  const existing = new Set(
    (await db.select({ url: monitors.url }).from(monitors).where(eq(monitors.userId, owner.id))).map(
      (m) => m.url,
    ),
  );
  const toInsert = seedMonitors
    .filter((m) => !existing.has(m.url))
    .map((m) => ({ ...m, userId: owner.id }));

  if (toInsert.length === 0) {
    console.log(`Nothing to seed: ${owner.email} already has all starter monitors.`);
    return;
  }

  const inserted = await db.insert(monitors).values(toInsert).returning({ name: monitors.name });
  console.log(`Seeded for ${owner.email}: ${inserted.map((m) => m.name).join(", ")}`);
}

main()
  .catch((err) => {
    console.error(err instanceof Error ? err.message : err);
    process.exitCode = 1;
  })
  .finally(closeDb);
