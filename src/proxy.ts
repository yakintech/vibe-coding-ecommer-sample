import { NextResponse, type NextRequest } from "next/server";
import { sessionCookieName } from "@/lib/auth-cookies";
import { protectedRouteRedirect } from "@/lib/auth-redirect";

/**
 * Optimistic redirect only. A page load under `/hesabim` or `/admin` without a
 * session cookie goes to `/giris?returnTo=…`. The cookie is not verified here
 * and no database is touched: a cookie being present is not a session. Every
 * protected page and Server Action checks the session itself (`requireUser`).
 */
export function proxy(request: NextRequest) {
  const target = protectedRouteRedirect({
    method: request.method,
    pathname: request.nextUrl.pathname,
    search: request.nextUrl.search,
    hasSessionCookie: request.cookies.has(
      sessionCookieName(process.env.NODE_ENV === "production"),
    ),
  });
  if (target === null) return NextResponse.next();
  return NextResponse.redirect(new URL(target, request.url));
}

// Literal, as Next.js requires. Keep in step with PROTECTED_PATH_PREFIXES in
// auth-redirect.ts. `:path*` also matches the section root.
export const config = {
  matcher: ["/hesabim/:path*", "/admin/:path*"],
};
