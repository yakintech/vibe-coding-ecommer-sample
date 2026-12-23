import Link from "next/link";
import { buttonClass } from "@/components/ui/button";
import { Container } from "@/components/ui/container";
import {
  COPYRIGHT_TEXT,
  FOOTER_DESCRIPTION,
  FOOTER_LINKS,
  LEGAL_FOOTER_LINKS,
  STORE_NAME,
} from "@/lib/footer";

/** Storefront footer. Static text and links only, so it stays in the static shell. */
export function StoreFooter() {
  return (
    <footer className="border-t border-border">
      <Container className="flex flex-col gap-6 py-8 md:flex-row md:items-start md:justify-between">
        <div>
          <p className="text-sm font-semibold tracking-tight text-foreground">{STORE_NAME}</p>
          <p className="mt-1 text-sm text-muted">{FOOTER_DESCRIPTION}</p>
        </div>
        <div className="flex flex-col gap-2 md:items-end">
          <nav aria-label="Alt menü">
            {/* Ghost buttons keep each link a 44px touch target; -mx-4 lines the text up with the column edge. */}
            <ul className="-mx-4 flex flex-wrap md:justify-end">
              {FOOTER_LINKS.map((link) => (
                <li key={link.href}>
                  <Link href={link.href} className={buttonClass({ variant: "ghost" })}>
                    {link.label}
                  </Link>
                </li>
              ))}
            </ul>
          </nav>
          <nav aria-label="Yasal">
            <ul className="-mx-4 flex flex-wrap md:justify-end">
              {LEGAL_FOOTER_LINKS.map((link) => (
                <li key={link.href}>
                  <Link href={link.href} className={buttonClass({ variant: "ghost" })}>
                    {link.label}
                  </Link>
                </li>
              ))}
            </ul>
          </nav>
        </div>
      </Container>
      <Container className="border-t border-border py-4">
        <p className="text-sm text-muted">{COPYRIGHT_TEXT}</p>
      </Container>
    </footer>
  );
}
