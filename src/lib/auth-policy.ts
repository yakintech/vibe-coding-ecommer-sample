import { DEFAULT_USER_ROLE, type UserRole } from "@/lib/user-roles";

/**
 * What the auth configuration writes on its own when the library creates a
 * user, an account or a session. Pure: `auth.ts` calls these from its
 * database hooks and `session-policy.ts` checks the session field on every
 * read.
 */

/**
 * The auth endpoint that checks the emailed one-time code. A session created
 * while this endpoint runs is the only one that completed both steps of
 * sign-in (password, then code).
 */
export const SECOND_FACTOR_PATH = "/two-factor/verify-otp";

export type NewUserFields = {
  role: UserRole;
  twoFactorEnabled: true;
};

/**
 * Fields every new account gets, whatever the sign-up request carried.
 *
 * - `role`: always `customer`. Admin is granted only in the database or by a
 *   script, never by sign-up. The library already drops a `role` sent by the
 *   client (`input: false`); this holds for any other way a user is created.
 * - `twoFactorEnabled`: the two-step plugin asks for the emailed code only
 *   when this is `true`, and its own default is `false`. Every account signs
 *   in with a code, so every account starts with it on.
 */
export function newUserFields(): NewUserFields {
  return { role: DEFAULT_USER_ROLE, twoFactorEnabled: true };
}

/**
 * The `image` written for a new user: the one sent with sign-up, or `null`.
 * Without this the library leaves the field undefined when none was sent,
 * while its made-up user for a taken address (`syntheticSignUpUser`) has
 * `null`; once the answer is serialized, a missing key and `null` tell the
 * two apart.
 */
export function newUserImage(image: string | null | undefined): string | null {
  return image ?? null;
}

export type SyntheticUserSource = {
  /** What the library puts in every user: name, email, emailVerified, image, createdAt, updatedAt. */
  coreFields: Record<string, unknown>;
  /** The `user.additionalFields` from the sign-up input, defaults applied (`role`). */
  additionalFields: Record<string, unknown>;
};

/**
 * The made-up user that sign-up answers with when the address already has
 * an account, so the answer does not tell whether it had. The library builds
 * one by itself, but it differs from a real new user in two ways that give
 * the answer away: `twoFactorEnabled` is the plugin's `false` instead of the
 * `true` that `newUserFields` writes, and the id is a 32-character random
 * string instead of a database ObjectId.
 *
 * So this one carries the same fields as a new user, `newUserFields` on top,
 * and takes its `id` from the caller, which makes it with the same ObjectId
 * class the database adapter uses. The library then reduces it to the user's
 * output fields, as it does a real one.
 */
export function syntheticSignUpUser(source: SyntheticUserSource, id: string): Record<string, unknown> {
  return { ...source.coreFields, ...source.additionalFields, ...newUserFields(), id };
}

export type SessionCreationFields = {
  twoFactorVerified: boolean;
};

/**
 * Marks a new session with whether it came from the second step of sign-in.
 *
 * The library opens a session in other places too: the password step opens
 * one before the two-step plugin deletes it, sign-up can open one, and a
 * "trusted device" cookie skips the code. Rather than rely on each of those
 * staying closed, the session records where it was created and `getSession`
 * accepts only sessions marked `true`. Anything else, including a path the
 * library did not report, is `false`.
 */
export function sessionCreationFields(endpointPath: unknown): SessionCreationFields {
  return { twoFactorVerified: endpointPath === SECOND_FACTOR_PATH };
}

/** The library's provider id for an email + password account. */
export const CREDENTIAL_PROVIDER_ID = "credential";

/** The two-step plugin's table; the adapter's `usePlural` stores it in `twoFactors`. */
export const SECOND_FACTOR_MODEL = "twoFactor";

/** An empty backup code list, in the form the plugin stores one (JSON, then encrypted). */
export const NO_BACKUP_CODES = "[]";

/**
 * Whether creating this account also creates the user's `twoFactor` record.
 * Only an email + password account does: it is the account that signs in
 * with the emailed code, and a user has at most one.
 */
export function needsSecondFactorRecord(providerId: unknown): boolean {
  return providerId === CREDENTIAL_PROVIDER_ID;
}

export type SecondFactorRecordFields = {
  userId: string;
  secret: string;
  backupCodes: string;
  verified: false;
};

/**
 * The `twoFactor` record written with every email + password account.
 *
 * The plugin counts failed code checks per account, and locks the account
 * after too many, only for a user that has this record; without it the only
 * limit is the tries allowed on each code, and a new code can be asked for
 * without end. The record exists for that counter.
 *
 * - `secret`: the authenticator-app secret, required by the table. That
 *   method is off; `auth.ts` stores a random value nobody knows, encrypted
 *   like the plugin's own, so it can never check a code.
 * - `backupCodes`: required too. An encrypted empty list: no backup code
 *   matches, and each wrong one counts towards the lock.
 * - `verified: false`: the authenticator app was never set up. The plugin
 *   then never offers it at sign-in, and if it is turned on later, enrolling
 *   replaces this record's secret and codes instead of refusing.
 */
export function secondFactorRecordFields(record: {
  userId: string;
  sealedSecret: string;
  sealedBackupCodes: string;
}): SecondFactorRecordFields {
  return {
    userId: record.userId,
    secret: record.sealedSecret,
    backupCodes: record.sealedBackupCodes,
    verified: false,
  };
}
