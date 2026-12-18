import { hostname } from "node:os";
import { sql } from "drizzle-orm";
import { connection } from "next/server";
import { db } from "@/db";
import { withTimeout } from "@/lib/redis";

// GET /api/health: "is this copy of the app able to serve requests?"
// Docker asks it to mark a container healthy/unhealthy. `instance` says
// WHICH replica answered, so you can watch Caddy spread requests around.
export async function GET() {
  await connection(); // run on every request, never at build time
  const instance = hostname(); // inside Docker: the container's id
  try {
    // A web server that can't reach Postgres can't serve any real page.
    await withTimeout(db.execute(sql`select 1`), 1500, "database ping");
    return Response.json({ ok: true, instance }, { headers: { "cache-control": "no-store" } });
  } catch {
    return Response.json(
      { ok: false, instance, error: "database unreachable" },
      { status: 503, headers: { "cache-control": "no-store" } },
    );
  }
}
