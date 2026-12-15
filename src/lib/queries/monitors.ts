import "server-only";

import { and, eq } from "drizzle-orm";
import { notFound } from "next/navigation";
import { z } from "zod";
import { db } from "@/db";
import { monitors } from "@/db/schema";
import { getCurrentUser } from "@/lib/session";

// One monitor, only if the signed-in user owns it.
// Someone else's monitor gets the SAME 404 as a monitor that doesn't exist,
// so nobody can find out which ids exist by trying them.
export async function getMyMonitor(id: string) {
  const user = await getCurrentUser();
  // A malformed id would make Postgres throw "invalid input syntax for uuid"
  // (a 500 error). Reject it first: it can't match anything anyway.
  if (!z.uuid().safeParse(id).success) notFound();

  const [monitor] = await db
    .select()
    .from(monitors)
    .where(and(eq(monitors.id, id), eq(monitors.userId, user.id)));
  if (!monitor) notFound();
  return monitor;
}
