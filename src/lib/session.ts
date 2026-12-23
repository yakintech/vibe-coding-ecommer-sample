import "server-only";
import { headers } from "next/headers";
import { redirect, unstable_rethrow } from "next/navigation";
import { cache } from "react";
import { getAuth, type Auth } from "@/lib/auth";
import {
  sessionReadFailedLogEntry,
  sessionRejectedLogEntry,
  sessionRevokeFailedLogEntry,
} from "@/lib/auth-log";
import { signInPath } from "@/lib/auth-redirect";
import {
  decideSession,
  sessionReadMethod,
  shouldRevokeRejectedSession,
  type SessionRejection,
  type SessionUser,
} from "@/lib/session-policy";

export type { SessionUser } from "@/lib/session-policy";

/**
 * The signed-in user, or `null`. Reads the request's cookies, so it runs at
 * request time: call it from a component inside `<Suspense>`, from a Server
 * Action or from a route handler, never inside `"use cache"`.
 *
 * Fails closed. A missing, forged or expired cookie, a session that did not
 * finish the emailed-code step or is past its absolute limit, and any error
 * (database down, auth not configured) all give `null`. A refused session and
 * an error are logged by name only: no cookie, token or email address.
 *
 * Writes nothing while a page renders. Called from a Server Action, it also
 * refreshes the session's idle expiry when due, in the database and the
 * cookie together, and deletes a session refused for its absolute limit or
 * for a missing code step (`sessionReadMethod`, `shouldRevokeRejectedSession`
 * in session-policy.ts).
 *
 * Within one render the result is shared (`cache`); a Server Action reads it
 * again on every call.
 */
export const getSession = cache(async (): Promise<SessionUser | null> => {
  // Outside the try: during prerendering this is where rendering stops, and
  // that must not be mistaken for a failed read.
  const requestHeaders = await headers();
  const method = sessionReadMethod(requestHeaders);

  try {
    const auth = await getAuth();
    const record = await auth.api.getSession({ headers: requestHeaders, method });
    const decision = decideSession(record, Date.now());
    if (decision.status === "signed-in") return decision.user;
    if (decision.status === "rejected") {
      console.warn(JSON.stringify(sessionRejectedLogEntry(decision.reason, decision.userId)));
      if (method === "POST" && shouldRevokeRejectedSession(decision.reason)) {
        await revokeRefusedSession(auth, requestHeaders, decision.reason);
      }
    }
    return null;
  } catch (error) {
    unstable_rethrow(error);
    console.error(JSON.stringify(sessionReadFailedLogEntry(error)));
    return null;
  }
});

/**
 * Deletes the request's session and clears its cookie, through the library's
 * sign-out. The session is already refused; a failure here is logged and the
 * answer stays `null`.
 */
async function revokeRefusedSession(
  auth: Auth,
  requestHeaders: Awaited<ReturnType<typeof headers>>,
  reason: SessionRejection,
): Promise<void> {
  try {
    await auth.api.signOut({ headers: requestHeaders });
  } catch (error) {
    unstable_rethrow(error);
    console.error(JSON.stringify(sessionRevokeFailedLogEntry(reason, error)));
  }
}

/**
 * The signed-in user; without one, the request goes to the sign-in page.
 * Call it at the top of every page, Server Action and route handler that
 * needs an account: `proxy.ts` only looks for the cookie.
 *
 * `returnTo` is the page to come back to after signing in. It is checked by
 * `signInPath` and dropped unless it is a path on this site.
 *
 * Redirects rather than calling `unauthorized()`: that API is experimental in
 * this Next.js version (it needs `experimental.authInterrupts`), and the
 * sign-in page is where a visitor without a session should land anyway, the
 * same place `proxy.ts` sends them. `redirect` throws, so this never returns
 * without a user; in a Server Action call it outside any `try`.
 */
export async function requireUser(returnTo?: string): Promise<SessionUser> {
  const user = await getSession();
  if (user === null) redirect(signInPath(returnTo));
  return user;
}
