import "server-only";

import { connection } from "next/server";

// "Now", for "updated 12s ago" labels. connection() marks the caller as
// request-time work (never prerendered), and keeping Date.now() out of
// component bodies keeps rendering pure.
export async function requestTime() {
  await connection();
  return Date.now();
}
