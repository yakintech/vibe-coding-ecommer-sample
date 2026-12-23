import { describe, expect, it } from "vitest";
import { ABOUT_PATH, CONTACT_PATH } from "./footer";
import { isCurrentPage } from "./nav-link";

describe("isCurrentPage", () => {
  it.each([
    ["the about page on itself", "/hakkimizda", ABOUT_PATH],
    ["the contact page on itself", "/iletisim", CONTACT_PATH],
    ["the home page on itself", "/", "/"],
    ["a category page on itself", "/kategori/corap", "/kategori/corap"],
    ["a trailing slash on the pathname", "/hakkimizda/", "/hakkimizda"],
    ["a trailing slash on the href", "/hakkimizda", "/hakkimizda/"],
    ["a trailing slash on both sides", "/hakkimizda/", "/hakkimizda/"],
  ])("marks the link current for %s", (_label, pathname, href) => {
    expect(isCurrentPage(pathname, href)).toBe(true);
  });

  it.each([
    ["a sub-path of the link", "/hakkimizda/ekip", "/hakkimizda"],
    ["the link's parent path", "/kategori", "/kategori/tisort"],
    ["another page", "/iletisim", "/hakkimizda"],
    ["a path that only shares a prefix", "/hakkimizdaxyz", "/hakkimizda"],
    ["the home link on another page", "/hakkimizda", "/"],
    ["another page while on home", "/", "/hakkimizda"],
    ["a sibling category", "/kategori/corap", "/kategori/tisort"],
  ])("does not mark the link current for %s", (_label, pathname, href) => {
    expect(isCurrentPage(pathname, href)).toBe(false);
  });

  it.each([
    ["a null pathname", null, "/hakkimizda"],
    ["an undefined pathname", undefined, "/hakkimizda"],
    ["an empty pathname", "", "/hakkimizda"],
    ["a null pathname with the home link", null, "/"],
    ["an empty pathname with the home link", "", "/"],
  ])("never marks the link current for %s", (_label, pathname, href) => {
    expect(isCurrentPage(pathname, href)).toBe(false);
  });

  it.each([
    ["on the home page", "/"],
    ["on the about page", "/hakkimizda"],
  ])("never marks an empty href current %s", (_label, pathname) => {
    expect(isCurrentPage(pathname, "")).toBe(false);
  });
});
