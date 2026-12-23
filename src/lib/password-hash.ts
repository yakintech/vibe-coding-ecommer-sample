import "server-only";
import { hash, verify, type Algorithm, type Options } from "@node-rs/argon2";
import { passwordVerifyFailedLogEntry } from "@/lib/auth-log";

/**
 * `Algorithm.Argon2id`. The package declares it as a `const enum`, which
 * `isolatedModules` cannot read as a value, so the member's number is written
 * out; the type still checks that it is a member.
 */
const ARGON2ID: Algorithm = 2;

/**
 * Argon2id with the OWASP Password Storage Cheat Sheet minimum: 19 MiB of
 * memory, 2 passes, 1 lane. The salt is random per hash (16 bytes, generated
 * by the package) and travels inside the hash string with these parameters, so
 * raising them later does not invalidate hashes already stored.
 */
export const ARGON2ID_OPTIONS = {
  algorithm: ARGON2ID,
  memoryCost: 19456,
  timeCost: 2,
  parallelism: 1,
  outputLen: 32,
} as const satisfies Options;

/** Hashes a password for storage, as `$argon2id$v=19$m=19456,t=2,p=1$<salt>$<hash>`. */
export function hashPassword(password: string): Promise<string> {
  return hash(password, ARGON2ID_OPTIONS);
}

/**
 * Whether `password` matches a stored hash. A stored value that is not a hash
 * this module wrote cannot be checked; that is logged and the password is
 * refused.
 */
export async function verifyPassword(input: { hash: string; password: string }): Promise<boolean> {
  try {
    return await verify(input.hash, input.password);
  } catch (error) {
    console.error(JSON.stringify(passwordVerifyFailedLogEntry(error)));
    return false;
  }
}
