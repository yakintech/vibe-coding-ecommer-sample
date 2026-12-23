import { describe, expect, it } from "vitest";
import { PRODUCT_SORTS } from "@/lib/validators/product";
import {
  CATEGORY_LINKS,
  CATEGORY_SORT_OPTIONS,
  CATEGORY_SORT_VALUES,
  DEFAULT_CATEGORY_SORT,
  SORT_PARAM,
  categoryFromSlug,
  categoryHref,
  categorySortHref,
  parseCategorySort,
  toProductSort,
} from "./category-page";

describe("categoryFromSlug", () => {
  it.each([
    ["tisort", "tshirt"],
    ["corap", "socks"],
  ] as const)("maps %j to the %s category", (slug, category) => {
    expect(categoryFromSlug(slug)).toBe(category);
  });

  it.each([
    ["an unknown word", "xyz"],
    ["the internal category name", "tshirt"],
    ["the other internal category name", "socks"],
    ["uppercase letters", "Tisort"],
    ["all uppercase", "CORAP"],
    ["the Turkish spelling", "tişört"],
    ["the Turkish spelling of socks", "çorap"],
    ["a leading space", " tisort"],
    ["a trailing space", "corap "],
    ["an empty string", ""],
    ["__proto__", "__proto__"],
    ["constructor", "constructor"],
    ["toString", "toString"],
    ["hasOwnProperty", "hasOwnProperty"],
    ["an array holding a valid slug", ["tisort"]],
    ["an operator object", { $ne: null }],
    ["null", null],
    ["undefined", undefined],
    ["a number", 0],
  ])("returns null for %s", (_label, slug) => {
    expect(categoryFromSlug(slug)).toBeNull();
  });
});

describe("categoryHref", () => {
  it.each([
    ["tshirt", "/kategori/tisort"],
    ["socks", "/kategori/corap"],
  ] as const)("points the %s category to %s", (category, href) => {
    expect(categoryHref(category)).toBe(href);
  });
});

describe("CATEGORY_LINKS", () => {
  it("has a t-shirt and a socks link with Turkish labels and the right addresses", () => {
    expect(CATEGORY_LINKS).toEqual([
      { category: "tshirt", slug: "tisort", label: "Tişört", href: "/kategori/tisort" },
      { category: "socks", slug: "corap", label: "Çorap", href: "/kategori/corap" },
    ]);
  });

  it("links only to slugs that resolve back to the same category", () => {
    for (const link of CATEGORY_LINKS) {
      expect(categoryFromSlug(link.slug)).toBe(link.category);
      expect(link.href).toBe(`/kategori/${link.slug}`);
    }
  });
});

describe("parseCategorySort", () => {
  it.each(CATEGORY_SORT_VALUES)("accepts %j", (value) => {
    expect(parseCategorySort(value)).toBe(value);
  });

  it("defaults to newest first", () => {
    expect(DEFAULT_CATEGORY_SORT).toBe("yeni");
  });

  it.each([
    ["a missing parameter", undefined],
    ["an empty value", ""],
    ["an unknown value", "populer"],
    ["the internal sort name", "price-asc"],
    ["uppercase letters", "FIYAT-ARTAN"],
    ["a trailing space", "fiyat-artan "],
    ["a repeated parameter", ["fiyat-artan", "fiyat-azalan"]],
    ["a repeated parameter with a single value", ["fiyat-artan"]],
    ["an operator object", { $ne: null }],
    ["a $gt operator object", { $gt: "" }],
    ["__proto__", "__proto__"],
    ["null", null],
    ["a number", 1],
  ])("falls back to the default sort for %s", (_label, value) => {
    expect(parseCategorySort(value)).toBe(DEFAULT_CATEGORY_SORT);
  });
});

describe("toProductSort", () => {
  it.each([
    ["yeni", "newest"],
    ["fiyat-artan", "price-asc"],
    ["fiyat-azalan", "price-desc"],
  ] as const)("maps %j to the service sort %j", (value, sort) => {
    expect(toProductSort(value)).toBe(sort);
  });

  it("gives an allow-listed service sort for an odd query value", () => {
    const sort = toProductSort(parseCategorySort({ $ne: null }));
    expect(sort).toBe("newest");
    expect(PRODUCT_SORTS).toContain(sort);
  });
});

describe("categorySortHref", () => {
  it.each([
    ["tshirt", "/kategori/tisort"],
    ["socks", "/kategori/corap"],
  ] as const)("leaves the parameter out for the default sort on %s", (category, href) => {
    expect(categorySortHref(category, DEFAULT_CATEGORY_SORT)).toBe(href);
  });

  it.each([
    ["tshirt", "fiyat-artan", "/kategori/tisort?sirala=fiyat-artan"],
    ["tshirt", "fiyat-azalan", "/kategori/tisort?sirala=fiyat-azalan"],
    ["socks", "fiyat-artan", "/kategori/corap?sirala=fiyat-artan"],
    ["socks", "fiyat-azalan", "/kategori/corap?sirala=fiyat-azalan"],
  ] as const)("adds the sort parameter for %s sorted %s", (category, sort, href) => {
    expect(categorySortHref(category, sort)).toBe(href);
  });

  it("produces links whose sort parameter parses back to the same sort", () => {
    for (const value of CATEGORY_SORT_VALUES) {
      const url = new URL(categorySortHref("socks", value), "https://example.test");
      expect(parseCategorySort(url.searchParams.get(SORT_PARAM) ?? undefined)).toBe(value);
    }
  });
});

describe("CATEGORY_SORT_OPTIONS", () => {
  it("offers every allowed sort exactly once, default first", () => {
    expect(CATEGORY_SORT_OPTIONS.map((option) => option.value)).toEqual([...CATEGORY_SORT_VALUES]);
    expect(CATEGORY_SORT_OPTIONS[0].value).toBe(DEFAULT_CATEGORY_SORT);
  });

  it("labels every option in Turkish", () => {
    expect(CATEGORY_SORT_OPTIONS.map((option) => option.label)).toEqual([
      "En yeni",
      "Fiyat: Düşükten yükseğe",
      "Fiyat: Yüksekten düşüğe",
    ]);
  });
});
