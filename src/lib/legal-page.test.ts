import { describe, expect, it } from "vitest";
import { LEGAL_PAGES } from "./legal-content";
import { legalSectionHeadingId, requireLegalPage } from "./legal-page";

describe("requireLegalPage", () => {
  it.each(LEGAL_PAGES.map((page) => [page.path, page] as const))(
    "returns the page defined for %s",
    (path, page) => {
      expect(requireLegalPage(path)).toBe(page);
    },
  );

  it.each([
    ["an unknown path", "/yok"],
    ["an empty string", ""],
    ["a trailing slash", "/kvkk/"],
    ["a path without the leading slash", "kvkk"],
    ["the home page", "/"],
  ])("throws for %s (%s)", (_label, path) => {
    expect(() => requireLegalPage(path)).toThrow(Error);
  });
});

describe("legalSectionHeadingId", () => {
  it.each([
    ["a plain id", "aktarim", "legal-aktarim"],
    ["a hyphenated id", "veri-sorumlusu", "legal-veri-sorumlusu"],
  ])("prefixes %s with legal-", (_label, sectionId, expected) => {
    expect(legalSectionHeadingId(sectionId)).toBe(expected);
  });

  it.each(LEGAL_PAGES.map((page) => [page.path, page] as const))(
    "gives every section heading on %s a distinct legal-<id> element id",
    (_path, page) => {
      const ids = page.sections.map((section) => legalSectionHeadingId(section.id));
      expect(ids).toEqual(page.sections.map((section) => `legal-${section.id}`));
      expect(new Set(ids).size).toBe(ids.length);
    },
  );
});
