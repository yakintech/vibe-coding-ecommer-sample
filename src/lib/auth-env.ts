import "server-only";

/** Shorter secrets are refused. `openssl rand -base64 32` gives 44 characters. */
export const AUTH_SECRET_MIN_LENGTH = 32;

export type AuthEnv = {
  /** Signs the auth cookies. Never log it, never send it to the client. */
  secret: string;
  /** Origin of the site, e.g. `https://example.com`. */
  baseURL: string;
};

/**
 * A required auth variable is missing or unusable. The name is what the log
 * keeps (see auth-log.ts), so a failed session read in production still says
 * that the cause is configuration.
 */
export class AuthEnvError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "AuthEnvError";
  }
}

/**
 * Reads what the auth library needs from the environment. Throws when a
 * variable is missing or unusable; there is no default to fall back to. The
 * messages name the variable and never quote its value.
 *
 * `env` is a parameter so that nothing is read when the module loads, which
 * keeps `pnpm build` working without these variables, and so that
 * `NEXT_PUBLIC_SITE_URL` is read at run time instead of being inlined at build.
 */
export function readAuthEnv(env: Record<string, string | undefined>): AuthEnv {
  const secret = env.BETTER_AUTH_SECRET;
  if (!secret) {
    throw new AuthEnvError(
      "BETTER_AUTH_SECRET is not set. Copy .env.example to .env.local and fill it in.",
    );
  }
  if (secret.length < AUTH_SECRET_MIN_LENGTH) {
    throw new AuthEnvError(
      `BETTER_AUTH_SECRET must be at least ${AUTH_SECRET_MIN_LENGTH} characters. Generate one with: openssl rand -base64 32`,
    );
  }

  const siteUrl = env.NEXT_PUBLIC_SITE_URL;
  if (!siteUrl) {
    throw new AuthEnvError(
      "NEXT_PUBLIC_SITE_URL is not set. Copy .env.example to .env.local and fill it in.",
    );
  }

  return { secret, baseURL: siteOrigin(siteUrl) };
}

function siteOrigin(siteUrl: string): string {
  let url: URL;
  try {
    url = new URL(siteUrl);
  } catch {
    throw new AuthEnvError("NEXT_PUBLIC_SITE_URL is not a valid URL.");
  }
  if (url.protocol !== "http:" && url.protocol !== "https:") {
    throw new AuthEnvError("NEXT_PUBLIC_SITE_URL must start with http:// or https://.");
  }
  return url.origin;
}
