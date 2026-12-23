import "server-only";
import { randomBytes } from "node:crypto";
import { getCurrentAdapter } from "better-auth";
import { mongodbAdapter } from "better-auth/adapters/mongodb";
import { symmetricEncrypt } from "better-auth/crypto";
import { betterAuth } from "better-auth/minimal";
import { nextCookies } from "better-auth/next-js";
import { twoFactor } from "better-auth/plugins/two-factor";
import { mongo } from "mongoose";
import { authCookieAttributes, authCookiePrefix } from "@/lib/auth-cookies";
import { sendSignInCode } from "@/lib/auth-email";
import { readAuthEnv, type AuthEnv } from "@/lib/auth-env";
import { authLibraryLogEntry, type AuthLibraryLogLevel } from "@/lib/auth-log";
import {
  NO_BACKUP_CODES,
  SECOND_FACTOR_MODEL,
  needsSecondFactorRecord,
  newUserFields,
  newUserImage,
  secondFactorRecordFields,
  sessionCreationFields,
  syntheticSignUpUser,
} from "@/lib/auth-policy";
import { connectDB } from "@/lib/db/connect";
import { hashPassword, verifyPassword } from "@/lib/password-hash";
import { SESSION_IDLE_SECONDS, SESSION_REFRESH_SECONDS } from "@/lib/session-policy";
import { DEFAULT_USER_ROLE, USER_ROLES } from "@/lib/user-roles";

/**
 * The Better Auth instance. Nothing here runs when the module loads: the
 * environment is read and the database connected on the first `getAuth()`
 * call, so `pnpm build` needs neither.
 *
 * There is no `app/api/auth` route handler. Sign-up, sign-in and the code
 * step are called from Server Actions as `auth.api.*`; the `nextCookies`
 * plugin writes the cookies those calls set. Read the session with
 * `getSession()` from `session.ts`, not with `auth.api.getSession`.
 *
 * Sign-in is two steps for every account: `auth.api.signInEmail` checks the
 * password and, instead of a session, returns `twoFactorRedirect: true` and
 * sets a short-lived `two_factor` cookie; `auth.api.sendTwoFactorOTP` emails a
 * code; `auth.api.verifyTwoFactorOTP` checks it and opens the session.
 *
 * What the sign-up and sign-in actions (#36) must know:
 *
 * - `sendTwoFactorOTP` answers `{ status: true }` even when the email could
 *   not be sent: the library catches the error from `sendOTP`, logs it and
 *   carries on. That answer does not mean a code went out. Until #51 every
 *   send fails (`auth-email.ts`).
 * - Never pass `trustDevice` to `verifyTwoFactorOTP`. It sets a 30-day
 *   cookie with which the password step opens a session by itself, skipping
 *   the code. `getSession` refuses such sessions (they were not created by
 *   the code step), so on that browser the account could not sign in at all
 *   until the cookie ran out.
 * - The code settings below are the library defaults (valid 3 minutes). #36
 *   asks for 10 minutes and a resend limit; set `otpOptions.period` there.
 * - Sign-up with an address that already has an account creates nothing and
 *   answers with a made-up user shaped like a new one (`customSyntheticUser`
 *   below). Even so, the sign-up action must not pass the `user` from that
 *   answer to the browser, and must give the same general message whether
 *   the address was new or taken.
 * - The two still differ in time: the library hashes the password in both
 *   cases, but only a new address also writes the user, its account and its
 *   `twoFactor` record in a transaction, so it answers later. Evening that
 *   out (a fixed minimum answer time, or rate limits) is for #36 and #49.
 *
 * And one for whoever writes password change: `changePassword` with
 * `revokeOtherSessions: true` opens its new session on `/change-password`,
 * which `sessionCreationFields` does not mark, so `getSession` would refuse
 * it and sign the user out. Widen the accepted paths on purpose then.
 */

type AuthDeps = {
  env: AuthEnv;
  db: mongo.Db;
  client: mongo.MongoClient;
  isProduction: boolean;
};

function createAuth({ env, db, client, isProduction }: AuthDeps) {
  return betterAuth({
    baseURL: env.baseURL,
    secret: env.secret,
    // `usePlural` gives `users`, `sessions`, `accounts`, `verifications` and
    // `twoFactors`. `users` is the collection `UserModel` reads, so there is
    // one user collection. The client turns on transactions (sign-up writes
    // the user and its password account together); they need the replica set
    // that `pnpm db:up` and Atlas provide.
    database: mongodbAdapter(db, { client, usePlural: true }),
    // Off by default too; stated so that it stays off. The library still
    // turns it on if `BETTER_AUTH_TELEMETRY=true` is set in the environment.
    telemetry: { enabled: false },
    logger: { level: "warn", log: writeLibraryLog },

    emailAndPassword: {
      enabled: true,
      // Sign-up must not open a session: a session needs the emailed code. It
      // also makes sign-up with a taken address answer like a new one.
      autoSignIn: false,
      // That answer's made-up user, given the same fields and id format as a
      // real new user (auth-policy.ts). The library's own `id` argument is a
      // 32-character string, so a fresh ObjectId is made here instead, with
      // the class the database adapter uses for real ids.
      customSyntheticUser: (params) => syntheticSignUpUser(params, new mongo.ObjectId().toHexString()),
      minPasswordLength: 8,
      maxPasswordLength: 128,
      // Password reset is not built yet; when it is, it ends every session.
      revokeSessionsOnPasswordReset: true,
      password: { hash: hashPassword, verify: verifyPassword },
    },

    user: {
      additionalFields: {
        // `input: false`: a `role` sent with sign-up is replaced by the
        // default, and one sent with a profile update is refused.
        role: {
          type: [...USER_ROLES],
          required: true,
          defaultValue: DEFAULT_USER_ROLE,
          input: false,
        },
      },
    },

    session: {
      expiresIn: SESSION_IDLE_SECONDS,
      updateAge: SESSION_REFRESH_SECONDS,
      // A GET read of the session never writes: no expiry push, no cookie,
      // no clean-up. Only a POST read does, and `getSession` sends one only
      // from a Server Action, the one place it can also write the cookie
      // (session-policy.ts, `sessionReadMethod`).
      deferSessionRefresh: true,
      // Every read goes to the database, so a revoked session ends at once.
      cookieCache: { enabled: false },
      additionalFields: {
        // Written only by the `session.create.before` hook below.
        twoFactorVerified: {
          type: "boolean",
          required: true,
          defaultValue: false,
          input: false,
        },
      },
    },

    // Identifiers of pending steps (the two-step cookie's key, code slots)
    // are stored as SHA-256 hashes, not as the value the browser holds.
    verification: { storeIdentifier: "hashed" },

    databaseHooks: {
      user: {
        create: {
          before: async (user) => ({ data: { ...newUserFields(), image: newUserImage(user.image) } }),
        },
      },
      account: {
        create: {
          // Sign-up writes the user and its password account in one
          // transaction, and this hook runs inside it: the `twoFactor` record
          // is written with the account or not at all. Without it there is
          // no per-account lock on wrong codes (auth-policy.ts).
          before: async (account, context) => {
            if (!needsSecondFactorRecord(account.providerId)) return;
            // Fail closed: without an endpoint context there is no key or
            // transaction to write with, so the account is not created.
            if (!context) throw new Error("A password account was created outside an auth endpoint.");
            const key = context.context.secretConfig;
            const [sealedSecret, sealedBackupCodes] = await Promise.all([
              symmetricEncrypt({ key, data: randomBytes(32).toString("base64url") }),
              symmetricEncrypt({ key, data: NO_BACKUP_CODES }),
            ]);
            // The transaction's adapter, not `context.context.adapter`, which
            // would write outside it.
            const adapter = await getCurrentAdapter(context.context.adapter);
            await adapter.create({
              model: SECOND_FACTOR_MODEL,
              data: secondFactorRecordFields({ userId: account.userId, sealedSecret, sealedBackupCodes }),
            });
          },
        },
      },
      session: {
        create: {
          before: async (_session, context) => ({
            data: sessionCreationFields(context?.path),
          }),
        },
      },
    },

    advanced: {
      cookiePrefix: authCookiePrefix(isProduction),
      // The library's own `__Secure-` name prefix is off so production names
      // start with `__Host-` (see auth-cookies.ts). `Secure` is still set in
      // production through `defaultCookieAttributes`, and the cookie writer
      // (better-call) forces `Secure`, `Path=/` and no `Domain` on any
      // `__Host-` name.
      useSecureCookies: false,
      defaultCookieAttributes: authCookieAttributes(isProduction),
    },

    // `rateLimit` is left at the library default: on in production, kept in
    // memory, 100 requests per 10 s and 3 per 10 s for sign-in and sign-up,
    // per IP. It runs only in the library's HTTP handler, which this app does
    // not mount, so it does not limit `auth.api.*` calls from Server Actions.
    // Those limits belong to the actions (issue #49).

    plugins: [
      twoFactor({
        // Codes go by email only; no authenticator app.
        totpOptions: { disable: true },
        otpOptions: {
          // Library defaults kept: 6 digits, valid 3 minutes, 5 tries per
          // code. Stored as a SHA-256 hash and deleted when used. Asking
          // for a new code is not limited here (#49).
          storeOTP: "hashed",
          sendOTP: ({ user, otp }) => sendSignInCode({ email: user.email, code: otp }),
        },
        // The limit across codes: 10 wrong codes in a row, whatever code
        // they were for (a wrong backup code counts too), lock the
        // account's code step for 15 minutes; a right code resets the count. Library defaults, written out so
        // they stay. The plugin keeps the count on the user's `twoFactor`
        // record, which the `account.create.before` hook above writes;
        // a user without that record would have only the per-code limit.
        accountLockout: { enabled: true, maxFailedAttempts: 10, durationSeconds: 15 * 60 },
      }),
      // Must stay last: it copies the cookies set by every hook before it
      // into the Server Action's response.
      nextCookies(),
    ],
  });
}

export type Auth = ReturnType<typeof createAuth>;

let authPromise: Promise<Auth> | null = null;

/**
 * The auth instance, created on first use. A failed creation (missing
 * variable, unreachable database) is not cached, so the next call retries.
 */
export function getAuth(): Promise<Auth> {
  authPromise ??= buildAuth().catch((error: unknown) => {
    authPromise = null;
    throw error;
  });
  return authPromise;
}

async function buildAuth(): Promise<Auth> {
  const env = readAuthEnv(process.env);
  const { connection } = await connectDB();
  const db = connection.db;
  if (!db) throw new Error("The MongoDB connection has no database handle.");
  return createAuth({
    env,
    db,
    client: connection.getClient(),
    isProduction: process.env.NODE_ENV === "production",
  });
}

/** The library's own log lines, reduced by `authLibraryLogEntry` to what is safe to keep. */
function writeLibraryLog(level: AuthLibraryLogLevel, message: string, ...args: unknown[]): void {
  const line = JSON.stringify(authLibraryLogEntry(level, message, args));
  if (level === "error") console.error(line);
  else if (level === "warn") console.warn(line);
  else console.info(line);
}
