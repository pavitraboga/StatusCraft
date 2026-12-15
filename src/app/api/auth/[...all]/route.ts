import { toNextJsHandler } from "better-auth/next-js";
import { auth } from "@/lib/auth";

// A "catch-all" Route Handler: [...all] matches /api/auth/ANYTHING
// (/api/auth/sign-in/email, /api/auth/sign-out, ...) and hands the request
// to Better Auth, which knows what each endpoint does.
export const { GET, POST } = toNextJsHandler(auth);
