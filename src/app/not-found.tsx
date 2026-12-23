import type { Metadata } from "next";
import Link from "next/link";
import { buttonClass } from "@/components/ui/button";
import { Container } from "@/components/ui/container";
import { EmptyState } from "@/components/ui/empty-state";
import { CATEGORY_LINKS } from "@/lib/category-page";

export const metadata: Metadata = {
  title: "Sayfa bulunamadı",
};

export default function NotFound() {
  return (
    <main className="flex flex-1 items-center">
      <Container>
        <h1 className="sr-only">Sayfa bulunamadı</h1>
        <EmptyState
          title="Aradığınız sayfayı bulamadık"
          description="Adres yanlış yazılmış ya da sayfa kaldırılmış olabilir. Ana sayfadan ya da kategorilerden alışverişe devam edebilirsiniz."
          action={
            <ul className="flex flex-wrap justify-center gap-3">
              <li>
                <Link href="/" className={buttonClass({})}>
                  Ana sayfaya dön
                </Link>
              </li>
              {CATEGORY_LINKS.map((link) => (
                <li key={link.href}>
                  <Link href={link.href} className={buttonClass({ variant: "secondary" })}>
                    {link.label}
                  </Link>
                </li>
              ))}
            </ul>
          }
        />
      </Container>
    </main>
  );
}
