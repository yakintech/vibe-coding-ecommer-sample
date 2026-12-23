"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import type { ReactNode } from "react";
import { buttonClass } from "@/components/ui/button";
import { isCurrentPage } from "@/lib/nav-link";

type NavLinkProps = {
  href: string;
  children: ReactNode;
};

/**
 * Header menu link that marks itself with `aria-current="page"` on its own
 * page. Reads the pathname, so it is a client leaf; the layout wraps it in
 * `<Suspense>` with `NavLinkFallback`, because on routes with an unknown
 * dynamic param (`/urun/[slug]`) the pathname is not known while prerendering.
 */
export function NavLink({ href, children }: NavLinkProps) {
  const pathname = usePathname();
  return (
    <Link
      href={href}
      aria-current={isCurrentPage(pathname, href) ? "page" : undefined}
      className={buttonClass({ variant: "ghost" })}
    >
      {children}
    </Link>
  );
}

/** Same link without the current-page mark; same size, so nothing shifts. */
export function NavLinkFallback({ href, children }: NavLinkProps) {
  return (
    <Link href={href} className={buttonClass({ variant: "ghost" })}>
      {children}
    </Link>
  );
}
