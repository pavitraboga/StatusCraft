import { eq } from "drizzle-orm";
import { db } from "@/db";
import { user } from "@/db/schema";

// Shared helper for scripts that act on behalf of a user:
//   npm run <script> -- you@example.com
export async function userFromArgs() {
  const email = process.argv[2]?.trim().toLowerCase();
  if (!email) {
    throw new Error("Pass the account email, e.g.  npm run db:seed -- you@example.com");
  }
  const [found] = await db.select().from(user).where(eq(user.email, email));
  if (!found) {
    throw new Error(`No account for ${email}. Sign up at http://localhost:3000/signup first.`);
  }
  return found;
}
