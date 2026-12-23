import { describe, expect, it } from "vitest";
import {
  DISTANCE_SALES_PATH,
  KVKK_PATH,
  LEGAL_DEMO_NOTICE,
  LEGAL_PAGES,
  PRE_INFORMATION_PATH,
  RETURNS_PATH,
  legalPageByPath,
  type LegalPage,
} from "./legal-content";

const pageRows = LEGAL_PAGES.map((page): [string, LegalPage] => [page.path, page]);

/** Every piece of text a legal page shows. */
function allText(page: LegalPage): string[] {
  return [
    page.title,
    page.description,
    ...page.sections.flatMap((section) => [section.title, ...section.paragraphs]),
  ];
}

describe("legal page paths", () => {
  it("defines the four legal pages at their Turkish addresses, in order", () => {
    expect(LEGAL_PAGES.map((page) => page.path)).toEqual([
      "/kvkk",
      "/mesafeli-satis-sozlesmesi",
      "/on-bilgilendirme",
      "/iade-ve-degisim",
    ]);
  });

  it.each([
    ["KVKK", KVKK_PATH, "/kvkk"],
    ["distance sales", DISTANCE_SALES_PATH, "/mesafeli-satis-sozlesmesi"],
    ["pre-information", PRE_INFORMATION_PATH, "/on-bilgilendirme"],
    ["returns", RETURNS_PATH, "/iade-ve-degisim"],
  ])("exports the %s path constant", (_label, constant, expected) => {
    expect(constant).toBe(expected);
  });

  it("never repeats a path", () => {
    const paths = LEGAL_PAGES.map((page) => page.path);
    expect(new Set(paths).size).toBe(paths.length);
  });

  it.each(pageRows)("keeps %s a site-relative path", (path) => {
    expect(path.startsWith("/")).toBe(true);
    expect(path.startsWith("//")).toBe(false);
    expect(path.startsWith("/\\")).toBe(false);
    expect(path).toMatch(/^\/[a-z0-9-]+$/);
  });
});

describe("legal page content", () => {
  it.each(pageRows)("gives %s a non-empty title and meta description", (_path, page) => {
    expect(page.title.trim().length).toBeGreaterThan(0);
    expect(page.description.trim().length).toBeGreaterThan(0);
  });

  it.each(pageRows)("gives %s at least one section", (_path, page) => {
    expect(page.sections.length).toBeGreaterThan(0);
  });

  it.each(pageRows)("gives every section on %s a title and a paragraph", (_path, page) => {
    for (const section of page.sections) {
      expect(section.title.trim().length).toBeGreaterThan(0);
      expect(section.paragraphs.length).toBeGreaterThan(0);
      for (const paragraph of section.paragraphs) {
        expect(paragraph.trim().length).toBeGreaterThan(0);
      }
    }
  });

  it.each(pageRows)("never repeats a section id on %s", (_path, page) => {
    const ids = page.sections.map((section) => section.id);
    expect(new Set(ids).size).toBe(ids.length);
  });

  it.each(pageRows)("uses section ids on %s that are valid element ids", (_path, page) => {
    for (const section of page.sections) {
      expect(section.id).toMatch(/^[a-z][a-z0-9-]*$/);
    }
  });

  it("never repeats a title across pages", () => {
    const titles = LEGAL_PAGES.map((page) => page.title);
    expect(new Set(titles).size).toBe(titles.length);
  });

  it("is plain serializable data", () => {
    expect(structuredClone(LEGAL_PAGES)).toEqual(LEGAL_PAGES);
  });
});

describe("LEGAL_DEMO_NOTICE", () => {
  const notice = LEGAL_DEMO_NOTICE.toLocaleLowerCase("tr");

  it("says the text is a sample/demo", () => {
    expect(notice).toContain("demo");
    expect(notice).toContain("örnek");
  });

  it("says it must be replaced with real legal text before real use", () => {
    expect(notice).toContain("gerçek kullanım");
    expect(notice).toContain("hukuki metin");
    expect(notice).toContain("değiştirilmeli");
  });
});

describe("no real personal or company data", () => {
  const rows = LEGAL_PAGES.flatMap((page) =>
    allText(page).map((text): [string, string] => [page.path, text]),
  );

  it.each(rows)("has no e-mail address on %s: %s", (_path, text) => {
    expect(text).not.toMatch(/[^\s@[\]]+@[^\s@[\]]+\.[^\s@[\]]+/);
    expect(text).not.toMatch(/mailto:/i);
  });

  it.each(rows)("has no phone number on %s: %s", (_path, text) => {
    // Seven or more digits, allowing the usual separators (+90 (212) 555 12 34).
    expect(text).not.toMatch(/\+?\d(?:[\s().-]*\d){6,}/);
    expect(text).not.toMatch(/tel:/i);
  });

  it.each(rows)("has no tax-number-like value on %s: %s", (_path, text) => {
    // VKN is 10 digits, TCKN 11; any run of 10+ digits is rejected.
    expect(text).not.toMatch(/\d{10,}/);
  });

  it("uses bracketed placeholders for company and contact details", () => {
    const text = LEGAL_PAGES.flatMap(allText).join("\n");
    expect(text).toMatch(/\[[^[\]]+\]/);
    for (const placeholder of [
      "[Şirket unvanı]",
      "[Adres]",
      "[E-posta adresi]",
      "[Telefon numarası]",
    ]) {
      expect(text).toContain(placeholder);
    }
  });

  it.each(rows)("keeps every bracket on %s a closed placeholder: %s", (_path, text) => {
    const withoutPlaceholders = text.replace(/\[[^[\]]+\]/g, "");
    expect(withoutPlaceholders).not.toMatch(/[[\]]/);
  });
});

describe("legalPageByPath", () => {
  it.each(pageRows)("returns the page defined for %s", (path, page) => {
    expect(legalPageByPath(path)).toBe(page);
  });

  it.each([
    ["an unknown path", "/yok"],
    ["an empty string", ""],
    ["a trailing slash", "/kvkk/"],
    ["a path without the leading slash", "kvkk"],
    ["a nested path", "/kvkk/ek"],
    ["the home page", "/"],
    ["another store page", "/iletisim"],
  ])("returns undefined for %s (%s)", (_label, path) => {
    expect(legalPageByPath(path)).toBeUndefined();
  });
});
