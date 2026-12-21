import { describe, expect, it } from "vitest";
import { GUEST_CART_TTL_SECONDS } from "@/lib/cart";
import { CartModel } from "./cart";

describe("CartModel indexes", () => {
  it("expires guest carts 30 days after their last update, and only guest carts", () => {
    expect(GUEST_CART_TTL_SECONDS).toBe(30 * 24 * 60 * 60);

    const ttlIndexes = CartModel.schema
      .indexes()
      .filter(([, options]) => options.expireAfterSeconds !== undefined);

    expect(ttlIndexes).toEqual([
      [
        { updatedAt: 1 },
        expect.objectContaining({
          expireAfterSeconds: GUEST_CART_TTL_SECONDS,
          partialFilterExpression: { guestId: { $exists: true } },
        }),
      ],
    ]);
  });

  it("maintains updatedAt, which the TTL index depends on", () => {
    expect(CartModel.schema.path("updatedAt")).toBeDefined();
  });
});
