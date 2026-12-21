import { describe, expect, it } from "vitest";
import { productInputSchema } from "./product";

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
