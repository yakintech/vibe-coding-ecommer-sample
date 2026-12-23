import { existsSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { afterEach, describe, expect, it, vi } from "vitest";
import { CATEGORY_LINKS } from "./category-page";
import {
  ABOUT_PATH,
  CONTACT_PATH,
  COPYRIGHT_TEXT,
  COPYRIGHT_YEAR,
  FOOTER_DESCRIPTION,
  FOOTER_LINKS,
  LEGAL_FOOTER_LINKS,
  STORE_NAME,
} from "./footer";
import { LEGAL_PAGES } from "./legal-content";

const STORE_APP_DIR = fileURLToPath(new URL("../app/(store)", import.meta.url));

/**
 * The page file an href lands on under `app/(store)`, or `null` if there is
 * none. A segment matches its literal folder first, then a dynamic `[param]`
 * folder, the way the App Router resolves it.
 */
function pageFileFor(href: string): string | null {
  let dir = STORE_APP_DIR;
  for (const segment of href.split("/").filter(Boolean)) {
    const literal = join(dir, segment);
    if (existsSync(literal)) {
      dir = literal;
      continue;
    }
    const dynamic = readdirSync(dir, { withFileTypes: true }).find(
      (entry) => entry.isDirectory() && /^\[[^.\]]+\]$/.test(entry.name),
    );
    if (!dynamic) return null;
    dir = join(dir, dynamic.name);
  }
  const file = join(dir, "page.tsx");
  return existsSync(file) ? file : null;
}

describe("CONTACT_PATH", () => {
  it("points at the contact page address", () => {
    expect(CONTACT_PATH).toBe("/iletisim");
  });
});

describe("ABOUT_PATH", () => {
  it("points at the about page address", () => {
    expect(ABOUT_PATH).toBe("/hakkimizda");
  });
});

describe("FOOTER_LINKS", () => {
  it("lists exactly the existing pages, in display order", () => {
    expect(FOOTER_LINKS).toEqual([
      { label: "Ana sayfa", href: "/" },
      { label: "Tişört", href: "/kategori/tisort" },
      { label: "Çorap", href: "/kategori/corap" },
      { label: "Hakkımızda", href: "/hakkimizda" },
      { label: "İletişim", href: "/iletisim" },
    ]);
  });

  it("carries only a label and an href on each link", () => {
    for (const link of FOOTER_LINKS) {
      expect(Object.keys(link).sort()).toEqual(["href", "label"]);
    }
  });

  it("uses the category menu's labels and paths for the category links", () => {
    const categoryLinks = FOOTER_LINKS.slice(1, 1 + CATEGORY_LINKS.length);
    expect(categoryLinks).toEqual(
      CATEGORY_LINKS.map((link) => ({ label: link.label, href: link.href })),
    );
  });

  it("links the about entry to the about page path, right before contact", () => {
    expect(FOOTER_LINKS.at(-2)).toEqual({ label: "Hakkımızda", href: ABOUT_PATH });
  });

  it("links the contact entry to the contact page path", () => {
    expect(FOOTER_LINKS.at(-1)).toEqual({ label: "İletişim", href: CONTACT_PATH });
  });

  it.each(FOOTER_LINKS.map((link) => [link.label, link.href]))(
    "keeps the %s link a site-relative path (%s)",
    (_label, href) => {
      expect(href.startsWith("/")).toBe(true);
      expect(href.startsWith("//")).toBe(false);
      expect(href.startsWith("/\\")).toBe(false);
    },
  );

  it("never repeats an href", () => {
    const hrefs = FOOTER_LINKS.map((link) => link.href);
    expect(new Set(hrefs).size).toBe(hrefs.length);
  });

  it("has no social media or contact detail links", () => {
    for (const { href } of FOOTER_LINKS) {
      expect(href).not.toMatch(/^(https?:|mailto:|tel:)/i);
    }
  });

  it("is plain serializable data", () => {
    expect(structuredClone(FOOTER_LINKS)).toEqual(FOOTER_LINKS);
  });
});

describe("LEGAL_FOOTER_LINKS", () => {
  it("lists the four legal pages, in order, labelled with the page title", () => {
    expect(LEGAL_FOOTER_LINKS).toEqual([
      { label: "KVKK Aydınlatma Metni", href: "/kvkk" },
      { label: "Mesafeli Satış Sözleşmesi", href: "/mesafeli-satis-sozlesmesi" },
      { label: "Ön Bilgilendirme Formu", href: "/on-bilgilendirme" },
      { label: "İade ve Değişim Koşulları", href: "/iade-ve-degisim" },
    ]);
  });

  it("follows the legal pages' titles and paths", () => {
    expect(LEGAL_FOOTER_LINKS).toEqual(
      LEGAL_PAGES.map((page) => ({ label: page.title, href: page.path })),
    );
  });

  it("carries only a label and an href on each link", () => {
    for (const link of LEGAL_FOOTER_LINKS) {
      expect(Object.keys(link).sort()).toEqual(["href", "label"]);
    }
  });

  it("is a separate group: no legal link appears among the main footer links", () => {
    const mainHrefs = FOOTER_LINKS.map((link) => link.href);
    for (const { href } of LEGAL_FOOTER_LINKS) {
      expect(mainHrefs).not.toContain(href);
    }
  });

  it("never repeats an href across both groups", () => {
    const hrefs = [...FOOTER_LINKS, ...LEGAL_FOOTER_LINKS].map((link) => link.href);
    expect(new Set(hrefs).size).toBe(hrefs.length);
  });

  it.each(LEGAL_FOOTER_LINKS.map((link) => [link.label, link.href]))(
    "keeps the %s link a site-relative path (%s)",
    (_label, href) => {
      expect(href.startsWith("/")).toBe(true);
      expect(href.startsWith("//")).toBe(false);
      expect(href.startsWith("/\\")).toBe(false);
      expect(href).not.toMatch(/^(https?:|mailto:|tel:)/i);
    },
  );

  it("is plain serializable data", () => {
    expect(structuredClone(LEGAL_FOOTER_LINKS)).toEqual(LEGAL_FOOTER_LINKS);
  });
});

describe("footer link targets", () => {
  it.each(
    [...FOOTER_LINKS, ...LEGAL_FOOTER_LINKS].map((link) => [link.label, link.href]),
  )("lands the %s link on an existing page (%s)", (_label, href) => {
    expect(pageFileFor(href)).not.toBeNull();
  });

  it("does not resolve an address that has no page", () => {
    expect(pageFileFor("/yok")).toBeNull();
  });
});

describe("footer text", () => {
  it("names the store", () => {
    expect(STORE_NAME).toBe("Tişört & Çorap Mağazası");
  });

  it("shows the short description", () => {
    expect(FOOTER_DESCRIPTION).toBe("Tişört ve çorap modelleri.");
  });

  it("shows the copyright line with the fixed year", () => {
    expect(COPYRIGHT_YEAR).toBe(2026);
    expect(COPYRIGHT_TEXT).toBe("© 2026 Tişört & Çorap Mağazası");
  });
});

describe("copyright year", () => {
  afterEach(() => {
    vi.useRealTimers();
    vi.resetModules();
  });

  it.each([
    ["a later year", "2031-06-15T12:00:00Z"],
    ["an earlier year", "2020-01-01T00:00:00Z"],
    ["new year's eve", "2026-12-31T23:59:59Z"],
  ])("does not follow the current date in %s", async (_label, now) => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date(now));
    vi.resetModules();

    const fresh = await import("./footer");

    expect(fresh.COPYRIGHT_YEAR).toBe(2026);
    expect(fresh.COPYRIGHT_TEXT).toBe("© 2026 Tişört & Çorap Mağazası");
  });
});
