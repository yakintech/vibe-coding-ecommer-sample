import { CATEGORY_LINKS } from "@/lib/category-page";
import { LEGAL_PAGES } from "@/lib/legal-content";

/** Address of the contact page (`app/(store)/iletisim`). */
export const CONTACT_PATH = "/iletisim";

/** Address of the about page (`app/(store)/hakkimizda`). */
export const ABOUT_PATH = "/hakkimizda";

export type FooterLink = {
  label: string;
  href: string;
};

/**
 * Links in the storefront footer, in display order. Only pages that exist are
 * listed, so no link lands on a 404. Category links come from the top menu's
 * list, so both stay in step. Legal pages are a separate group below.
 */
export const FOOTER_LINKS: readonly FooterLink[] = [
  { label: "Ana sayfa", href: "/" },
  ...CATEGORY_LINKS.map((link) => ({ label: link.label, href: link.href })),
  { label: "Hakkımızda", href: ABOUT_PATH },
  { label: "İletişim", href: CONTACT_PATH },
];

/** Legal page links, shown as their own group; derived so paths live in one place. */
export const LEGAL_FOOTER_LINKS: readonly FooterLink[] = LEGAL_PAGES.map((page) => ({
  label: page.title,
  href: page.path,
}));

export const STORE_NAME = "Tişört & Çorap Mağazası";

export const FOOTER_DESCRIPTION = "Tişört ve çorap modelleri.";

/**
 * Fixed copyright year. Not computed from the current date: a request-time
 * date would take the footer out of the static shell under Cache Components.
 */
export const COPYRIGHT_YEAR = 2026;

export const COPYRIGHT_TEXT = `© ${COPYRIGHT_YEAR} ${STORE_NAME}`;
