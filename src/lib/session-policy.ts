import { z } from "zod";
import { USER_ROLES, type UserRole } from "@/lib/user-roles";

/**
 * Idle limit: a session expires this long after it was last refreshed. The
 * auth library stores `expiresAt = last refresh + this` in the database and
 * gives the cookie the same lifetime.
 *
 * Only a Server Action refreshes (see `sessionReadMethod`). Rendering a page
 * reads the session without writing anything, because a Server Component
 * cannot set the cookie, and pushing only the database's expiry forward
 * would leave the two apart. So "idle" means no Server Action (sign-in, add
 * to cart, checkout and the like) in that time; a visitor who only browses
 * pages is signed out 6 to 7 days after the last Server Action.
 */
export const SESSION_IDLE_SECONDS = 7 * 24 * 60 * 60;

/**
 * How often a refresh actually happens: a Server Action that reads a session
 * at least this old since its last refresh moves `expiresAt` and the cookie's
 * lifetime forward together; a younger session is left as it is. With a one
 * day step, a session expires between 6 and 7 days after the last Server
 * Action.
 */
export const SESSION_REFRESH_SECONDS = 24 * 60 * 60;

/**
 * Absolute limit: a session ends this long after sign-in however much it is
 * used. The auth library has no such limit, so `decideSession` applies it from
 * the session's `createdAt`, which a refresh does not change. Admin sessions
 * are kept to one working day.
 */
export const SESSION_ABSOLUTE_SECONDS: Record<UserRole, number> = {
  customer: 30 * 24 * 60 * 60,
  admin: 12 * 60 * 60,
};

/** A `createdAt` this far ahead of the clock is another server's drift; further ahead is not a session we issued. */
const CLOCK_SKEW_MS = 5 * 60 * 1000;

/** What the rest of the application may know about the signed-in user. */
export type SessionUser = {
  userId: string;
  email: string;
  name: string;
  role: UserRole;
};

/** Why a session the library returned is still not accepted. */
export type SessionRejection =
  | "malformed"
  | "user-mismatch"
  | "expired"
  | "issued-in-future"
  | "absolute-limit"
  | "second-factor-missing";

/** The request header Next.js sends with every Server Action call. */
export const SERVER_ACTION_HEADER = "next-action";

export type SessionReadMethod = "GET" | "POST";

/**
 * How `getSession` asks the auth library for the session. With the
 * library's `deferSessionRefresh` (auth.ts), a GET read never writes, and a
 * POST read refreshes a session that is due (database and cookie together)
 * and deletes one that has expired.
 *
 * POST only for a Server Action: it is where the cookie can be written (the
 * `nextCookies` plugin sets it on the action's response). Anything else,
 * page rendering included, reads with GET; so does an action form sent
 * before the page's JavaScript has loaded, which carries no such header and
 * so refreshes nothing. The header is the request's own,
 * as in `nextCookies`; a page request that fakes it can only move the
 * database's expiry of its own session ahead of its cookie's, and the cookie
 * still ends first.
 */
export function sessionReadMethod(requestHeaders: { get(name: string): string | null }): SessionReadMethod {
  const action = requestHeaders.get(SERVER_ACTION_HEADER);
  return action !== null && action !== "" ? "POST" : "GET";
}

/**
 * Whether a refused session is also deleted, rather than left to expire.
 * Only for sessions that are whole but must not be used: past the absolute
 * limit, or opened without the emailed code. A record that is malformed,
 * belongs to another user or is dated in the future points to a fault to
 * look into, and is kept; an expired one the library deletes itself.
 * `getSession` deletes only on a POST read, where the cookie can be cleared
 * too.
 */
export function shouldRevokeRejectedSession(reason: SessionRejection): boolean {
  return reason === "absolute-limit" || reason === "second-factor-missing";
}

export type SessionDecision =
  | { status: "signed-in"; user: SessionUser }
  | { status: "signed-out" }
  | { status: "rejected"; reason: SessionRejection; userId?: string };

const objectId = z.string().regex(/^[0-9a-f]{24}$/i);

// Parses what the auth library read from the database, not client input:
// only the fields used below are kept, and a shape that does not match is no
// session. Text lengths are bounded where the values are written (sign-up).
const sessionRecordSchema = z.object({
  session: z.object({
    userId: objectId,
    createdAt: z.date(),
    expiresAt: z.date(),
    // Set by `sessionCreationFields` (auth-policy.ts); absent on a session
    // written before the field existed, which is therefore not accepted.
    twoFactorVerified: z.boolean().optional(),
  }),
  user: z.object({
    id: objectId,
    email: z.string().min(1),
    name: z.string(),
    role: z.enum(USER_ROLES),
  }),
});

/**
 * Decides whether the auth library's session record is a signed-in user.
 * Fails closed:
 *
 * - no record (no cookie, a cookie the library could not verify, an unknown
 *   or expired token): `signed-out`;
 * - a record with an unexpected shape or an unknown role, a session that
 *   belongs to another user, one past its expiry, one dated in the future,
 *   one past the absolute limit for its role, or one that did not come from
 *   the second step of sign-in: `rejected`, with the reason for the log.
 *
 * `nowMs` is passed in so the decision can be tested without a clock.
 */
export function decideSession(record: unknown, nowMs: number): SessionDecision {
  if (record === null || record === undefined) return { status: "signed-out" };

  const parsed = sessionRecordSchema.safeParse(record);
  if (!parsed.success) return { status: "rejected", reason: "malformed" };

  const { session, user } = parsed.data;
  const userId = user.id;
  const reject = (reason: SessionRejection): SessionDecision => ({
    status: "rejected",
    reason,
    userId,
  });

  if (session.userId.toLowerCase() !== userId.toLowerCase()) return reject("user-mismatch");
  if (session.expiresAt.getTime() <= nowMs) return reject("expired");

  const createdAtMs = session.createdAt.getTime();
  if (createdAtMs > nowMs + CLOCK_SKEW_MS) return reject("issued-in-future");
  if (nowMs - createdAtMs >= SESSION_ABSOLUTE_SECONDS[user.role] * 1000) {
    return reject("absolute-limit");
  }

  if (session.twoFactorVerified !== true) return reject("second-factor-missing");

  return {
    status: "signed-in",
    user: { userId, email: user.email, name: user.name, role: user.role },
  };
}
