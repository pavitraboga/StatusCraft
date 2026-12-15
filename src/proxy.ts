import { getSessionCookie } from "better-auth/cookies";
import { NextResponse, type NextRequest } from "next/server";

// Proxy (called "middleware" before Next.js 16) runs BEFORE the page.
// This is only an OPTIMISTIC check: "is there a session cookie at all?"
// It doesn't verify the cookie against the database (that's too slow to do
// on every request here). The real check is getCurrentUser() in the
// Data Access Layer, which runs next to every database query.
// Its job is just to bounce obviously signed-out visitors early.
export function proxy(request: NextRequest) {
  if (!getSessionCookie(request)) {
    const login = new URL("/login", request.url);
    // Remember where they were going, so we can send them back after login.
    login.searchParams.set("next", request.nextUrl.pathname);
    return NextResponse.redirect(login);
  }
  return NextResponse.next();
}

export const config = {
  matcher: ["/dashboard/:path*"],
};
