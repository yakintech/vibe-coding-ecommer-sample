import { describe, expect, it } from "vitest";
import {
  PRODUCT_SORTS,
  categoryListingSchema,
  productInputSchema,
  productSlugSchema,
} from "./product";

const base = {
  name: "Siyah Basic Tişört",
  slug: "siyah-basic-tisort",
  category: "tshirt",
  basePrice: 34990,
};

describe("productInputSchema", () => {
  it("accepts a t-shirt with letter sizes", () => {
    const result = productInputSchema.safeParse({
      ...base,
      variants: [{ sku: "TS-BLK-M", color: "Siyah", size: "M", stock: 10 }],
    });
    expect(result.success).toBe(true);
  });

  it("rejects a sock size on a t-shirt", () => {
    const result = productInputSchema.safeParse({
      ...base,
      variants: [{ sku: "TS-BLK-X", color: "Siyah", size: "36-40", stock: 10 }],
    });
    expect(result.success).toBe(false);
  });

  it("rejects duplicate SKUs within one product", () => {
    const result = productInputSchema.safeParse({
      ...base,
      variants: [
        { sku: "TS-BLK-M", color: "Siyah", size: "M", stock: 10 },
        { sku: "TS-BLK-M", color: "Siyah", size: "L", stock: 10 },
      ],
    });
    expect(result.success).toBe(false);
  });

  it("rejects fractional prices", () => {
    expect(productInputSchema.safeParse({ ...base, basePrice: 349.9 }).success).toBe(false);
  });
});

describe("productInputSchema slug", () => {
  it("rejects a slug that the product page could not look up", () => {
    const slug = "a".repeat(121);
    expect(productSlugSchema.safeParse(slug).success).toBe(false);
    expect(productInputSchema.safeParse({ ...base, slug }).success).toBe(false);
  });

  it("accepts the longest slug the product page can look up", () => {
    const slug = "a".repeat(120);
    expect(productSlugSchema.safeParse(slug).success).toBe(true);
    expect(productInputSchema.safeParse({ ...base, slug }).success).toBe(true);
  });
});

describe("productSlugSchema", () => {
  it("accepts a slug as slugify produces it", () => {
    expect(productSlugSchema.safeParse("siyah-basic-tisort").success).toBe(true);
  });

  it.each(["", "Siyah", "siyah--tisort", "-siyah", "siyah tisort", "a".repeat(121)])(
    "rejects %j",
    (slug) => {
      expect(productSlugSchema.safeParse(slug).success).toBe(false);
    },
  );

  it("rejects values that are not strings", () => {
    expect(productSlugSchema.safeParse({ $ne: null }).success).toBe(false);
  });
});

describe("categoryListingSchema", () => {
  it.each([
    ["tshirt", "newest"],
    ["tshirt", "price-asc"],
    ["socks", "price-desc"],
  ] as const)("accepts the %s category sorted %s", (category, sort) => {
    expect(categoryListingSchema.parse({ category, sort })).toEqual({ category, sort });
  });

  it("allows exactly the three service sorts", () => {
    expect([...PRODUCT_SORTS]).toEqual(["newest", "price-asc", "price-desc"]);
  });

  it("drops fields outside the schema", () => {
    const parsed = categoryListingSchema.parse({
      category: "socks",
      sort: "newest",
      isActive: false,
      $where: "1",
    });
    expect(parsed).toEqual({ category: "socks", sort: "newest" });
  });

  it.each([
    ["an unknown category", { category: "hats", sort: "newest" }],
    ["the URL word instead of the category", { category: "tisort", sort: "newest" }],
    ["an uppercase category", { category: "TSHIRT", sort: "newest" }],
    ["an operator object as category", { category: { $ne: null }, sort: "newest" }],
    ["a missing category", { sort: "newest" }],
    ["an unknown sort", { category: "tshirt", sort: "popular" }],
    ["the URL word instead of the sort", { category: "tshirt", sort: "fiyat-artan" }],
    ["an operator object as sort", { category: "tshirt", sort: { $ne: null } }],
    ["a sort spec object", { category: "tshirt", sort: { basePrice: 1 } }],
    ["a missing sort", { category: "tshirt" }],
  ])("rejects %s", (_label, input) => {
    expect(categoryListingSchema.safeParse(input).success).toBe(false);
  });
});
