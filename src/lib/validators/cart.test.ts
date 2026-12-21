import { describe, expect, it } from "vitest";
import { MAX_QUANTITY_PER_LINE } from "@/lib/cart";
import { addToCartInputSchema, guestIdSchema } from "./cart";

describe("addToCartInputSchema", () => {
  it("accepts a SKU and a quantity", () => {
    const result = addToCartInputSchema.safeParse({ sku: "TS-BASIC-SIYAH-M", quantity: 2 });
    expect(result.success).toBe(true);
  });

  it("trims the SKU", () => {
    const result = addToCartInputSchema.parse({ sku: "  TS-BASIC-SIYAH-M ", quantity: 1 });
    expect(result.sku).toBe("TS-BASIC-SIYAH-M");
  });

  it("accepts the per-line limit as quantity", () => {
    const result = addToCartInputSchema.safeParse({ sku: "TS-M", quantity: MAX_QUANTITY_PER_LINE });
    expect(result.success).toBe(true);
  });

  it.each([0, -1, 1.5, MAX_QUANTITY_PER_LINE + 1, Number.NaN, Infinity, "2", null, undefined])(
    "rejects quantity %j",
    (quantity) => {
      expect(addToCartInputSchema.safeParse({ sku: "TS-M", quantity }).success).toBe(false);
    },
  );

  it.each([
    ["an empty string", ""],
    ["only spaces", "   "],
    ["an overlong string", "A".repeat(65)],
    ["a query operator object", { $ne: null }],
    ["an array", ["TS-M"]],
    ["a number", 42],
    ["null", null],
    ["undefined", undefined],
  ])("rejects a SKU that is %s", (_label, sku) => {
    expect(addToCartInputSchema.safeParse({ sku, quantity: 1 }).success).toBe(false);
  });

  it("drops fields the customer must not set", () => {
    const result = addToCartInputSchema.parse({
      sku: "TS-M",
      quantity: 1,
      price: 1,
      productId: "65f000000000000000000001",
      guestId: "someone-elses-cart-id",
    });
    expect(result).toEqual({ sku: "TS-M", quantity: 1 });
  });
});

describe("guestIdSchema", () => {
  it.each(["3f0c2a4e-9b1d-4c7a-8e2f-5a6b7c8d9e0f", "aB3_-".repeat(8)])("accepts %j", (id) => {
    expect(guestIdSchema.safeParse(id).success).toBe(true);
  });

  it.each([
    ["too short", "abc"],
    ["too long", "a".repeat(129)],
    ["with other characters", "aaaaaaaaaaaaaaaa$ne"],
    ["an operator object", { $ne: null }],
    ["empty", ""],
  ])("rejects an id that is %s", (_label, id) => {
    expect(guestIdSchema.safeParse(id).success).toBe(false);
  });
});
