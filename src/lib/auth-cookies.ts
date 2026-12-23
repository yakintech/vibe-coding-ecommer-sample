/**
 * Names and attributes of the auth cookies. Shared by the auth configuration,
 * which issues them, and `proxy.ts`, which only looks for the session cookie.
 * Pure: `proxy.ts` cannot load server-only modules.
 */

const COOKIE_PREFIX = "auth";

/** The auth library names the session cookie `<prefix>.session_token`. */
const SESSION_COOKIE_KEY = "session_token";

/**
 * Prefix of every auth cookie (`advanced.cookiePrefix`). `__Host-` pins a
 * cookie to this exact host over HTTPS, which plain `http://localhost` cannot
 * satisfy, so the prefix is production-only (same rule as the guest cart
 * cookie).
 *
 * The library would otherwise prepend its own `__Secure-` to every name on an
 * `https://` base URL, giving `__Secure-__Host-…`, which browsers treat as a
 * `__Secure-` cookie only. `auth.ts` turns that off (`useSecureCookies:
 * false`) so the name starts with `__Host-`; the `Secure` attribute comes from
 * `authCookieAttributes` instead.
 */
export function authCookiePrefix(isProduction: boolean): string {
  return isProduction ? `__Host-${COOKIE_PREFIX}` : COOKIE_PREFIX;
}

/** The session cookie: `__Host-auth.session_token` in production, `auth.session_token` otherwise. */
export function sessionCookieName(isProduction: boolean): string {
  return `${authCookiePrefix(isProduction)}.${SESSION_COOKIE_KEY}`;
}

/**
 * Attributes every auth cookie carries (`advanced.defaultCookieAttributes`).
 * No `Domain`: a `__Host-` cookie must not have one. Lifetime is set per
 * cookie by the auth library.
 */
export function authCookieAttributes(isProduction: boolean) {
  return {
    httpOnly: true,
    secure: isProduction,
    sameSite: "lax",
    path: "/",
  } as const;
}
