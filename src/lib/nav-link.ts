/**
 * Whether a menu link points at the page being shown, so it can carry
 * `aria-current="page"`. Exact match only: `/hakkimizda` is not current on
 * `/hakkimizda/ekip`. A trailing slash on either side is ignored; an unknown
 * pathname (`null`, empty) is never current.
 */
export function isCurrentPage(pathname: string | null | undefined, href: string): boolean {
  if (!pathname || !href) return false;
  return trimTrailingSlash(pathname) === trimTrailingSlash(href);
}

function trimTrailingSlash(path: string): string {
  return path.replace(/\/+$/, "") || "/";
}
