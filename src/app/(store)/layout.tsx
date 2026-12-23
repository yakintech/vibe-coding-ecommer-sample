import Link from "next/link";
import { Suspense } from "react";
import { buttonClass } from "@/components/ui/button";
import { CartIndicator, CartIndicatorFallback } from "@/components/store/cart-indicator";
import { CATEGORY_LINKS } from "@/lib/category-page";

export default function StoreLayout({ children }: LayoutProps<"/">) {
  return (
    <>
      <header className="border-b border-border">
        <div className="mx-auto flex h-16 w-full max-w-6xl items-center justify-between px-4">
          <Link href="/" className="text-lg font-semibold tracking-tight">
            Mağaza
          </Link>
          <nav aria-label="Ana menü">
            <ul className="flex items-center gap-2 sm:gap-4">
              {CATEGORY_LINKS.map((link) => (
                <li key={link.category}>
                  <Link href={link.href} className={buttonClass({ variant: "ghost" })}>
                    {link.label}
                  </Link>
                </li>
              ))}
              <li>
                <Link href="/iletisim" className={buttonClass({ variant: "ghost" })}>
                  İletişim
                </Link>
              </li>
              <li>
                {/* Per-visitor, read at request time; the rest of the header is in the static shell. */}
                <Suspense fallback={<CartIndicatorFallback />}>
                  <CartIndicator />
                </Suspense>
              </li>
            </ul>
          </nav>
        </div>
      </header>
      <main className="mx-auto w-full max-w-6xl flex-1 px-4 py-10">{children}</main>
      <footer className="border-t border-zinc-200 py-6 text-center text-sm text-zinc-500">
        Tişört & Çorap Mağazası
      </footer>
    </>
  );
}
