/**
 * Where a visitor without a session is sent, and where they may be sent back
 * to afterwards. Pure: `proxy.ts`, `requireUser` and the sign-in flow share it.
 */

export const SIGN_IN_PATH = "/giris";

/** Query parameter that carries the page to return to after signing in. */
export const RETURN_TO_PARAM = "returnTo";

/**
 * Sections that need a session. `proxy.ts` repeats these in its `matcher`,
 * which Next.js requires to be a literal.
 */
export const PROTECTED_PATH_PREFIXES = ["/hesabim", "/admin"] as const;

const MAX_RETURN_TO_LENGTH = 2048;

/** Browsers drop tabs and newlines from a URL and read `\` as `/`, so `/\t/host` or `/\host` would leave the site. */
const CONTROL_OR_BACKSLASH = /[\u0000-\u001f\u007f\\]/;

/** Only used to resolve a candidate path; never requested. */
const PARSE_BASE = "http://return-to.invalid";

/** Whether `pathname` is a protected section or a page under one. `/hesabimda` is not under `/hesabim`. */
export function isProtectedPath(pathname: string): boolean {
  return PROTECTED_PATH_PREFIXES.some(
    (prefix) => pathname === prefix || pathname.startsWith(`${prefix}/`),
  );
}

/**
 * The path a `returnTo` value may redirect to, or `null` when it is not a
 * path on this site. The value comes from the URL and is untrusted: anything
 * that is not a string starting with a single `/`, that carries a backslash or
 * a control character, or that resolves to another origin is refused.
 *
 * The result is the normalized path with its query and fragment. Normalizing
 * can itself produce a leading `//` (`/.//host`), so that is checked again.
 */
export function safeReturnTo(value: unknown): string | null {
  if (typeof value !== "string") return null;
  if (value.length === 0 || value.length > MAX_RETURN_TO_LENGTH) return null;
  if (!value.startsWith("/") || value.startsWith("//")) return null;
  if (CONTROL_OR_BACKSLASH.test(value)) return null;

  let url: URL;
  try {
    url = new URL(value, PARSE_BASE);
  } catch {
    return null;
  }
  if (url.origin !== PARSE_BASE) return null;

  const path = `${url.pathname}${url.search}${url.hash}`;
  return path.startsWith("//") ? null : path;
}

function isSignInPath(path: string): boolean {
  return (
    path === SIGN_IN_PATH ||
    path.startsWith(`${SIGN_IN_PATH}/`) ||
    path.startsWith(`${SIGN_IN_PATH}?`) ||
    path.startsWith(`${SIGN_IN_PATH}#`)
  );
}

/**
 * The sign-in page address, carrying `returnTo` when it is a safe path on this
 * site. An unsafe value, or the sign-in page itself, is dropped.
 */
export function signInPath(returnTo?: unknown): string {
  const target = safeReturnTo(returnTo);
  if (target === null || isSignInPath(target)) return SIGN_IN_PATH;
  return `${SIGN_IN_PATH}?${RETURN_TO_PARAM}=${encodeURIComponent(target)}`;
}

/** Page loads. A Server Action is a POST to the page's path and is left to the action itself. */
const REDIRECTED_METHODS = new Set(["GET", "HEAD"]);

/**
 * The optimistic check `proxy.ts` makes: a page load under a protected section
 * that carries no session cookie goes to the sign-in page, with the requested
 * page as `returnTo`. `null` means let the request through.
 *
 * Only page loads are redirected. A Server Action posted without a cookie
 * reaches the action, which rejects it with `requireUser`; redirecting the
 * POST here would replay it against the sign-in page.
 *
 * A cookie being present is not a session. The page or action still verifies
 * it with `requireUser`.
 */
export function protectedRouteRedirect(request: {
  method: string;
  pathname: string;
  search: string;
  hasSessionCookie: boolean;
}): string | null {
  if (!REDIRECTED_METHODS.has(request.method.toUpperCase())) return null;
  if (!isProtectedPath(request.pathname) || request.hasSessionCookie) return null;
  return signInPath(`${request.pathname}${request.search}`);
}
