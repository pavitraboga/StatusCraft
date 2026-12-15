// "server-only" makes the build FAIL if a Client Component ever imports
// this file, so session logic can never leak into browser code.
import "server-only";

import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { cache } from "react";
import { auth } from "./auth";

export type CurrentUser = { id: string; name: string; email: string };

// The Data Access Layer's front door: THE one place that answers
// "who is making this request?". Every query for user data goes through it.
//
// React's cache() means: within one request, the first call does the work
// and later calls reuse the answer. The layout, the page and the sidebar
// can all ask without hitting the database three times.
export const getCurrentUser = cache(async (): Promise<CurrentUser> => {
  const session = await auth.api.getSession({ headers: await headers() });
  if (!session) redirect("/login");

  // Return only what the app needs, not the whole session object.
  const { id, name, email } = session.user;
  return { id, name, email };
});
