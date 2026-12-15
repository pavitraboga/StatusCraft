import { createAuthClient } from "better-auth/react";

// The BROWSER side of auth. Its methods (signIn.email, signUp.email, signOut)
// send requests to /api/auth/* on our own server. No base URL needed, since
// the API lives on the same domain as the pages.
export const authClient = createAuthClient();
