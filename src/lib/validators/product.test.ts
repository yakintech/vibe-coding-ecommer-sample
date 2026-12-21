import { describe, expect, it } from "vitest";
import { productInputSchema, productSlugSchema } from "./product";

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
