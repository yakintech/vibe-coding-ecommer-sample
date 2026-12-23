import { describe, expect, it } from "vitest";
import {
  cartItemCount,
  checkLineQuantity,
  countCartItems,
  maxLineQuantity,
  MAX_CART_LINES,
  MAX_QUANTITY_PER_LINE,
  planAddToCart,
  type CartLine,
} from "./cart";

const fullCart: CartLine[] = Array.from({ length: MAX_CART_LINES }, (_, index) => ({
  sku: `SKU-${index}`,
  quantity: 1,
}));

describe("cart limits", () => {
  it("allows 10 units per line and 50 lines per cart", () => {
    expect(MAX_QUANTITY_PER_LINE).toBe(10);
    expect(MAX_CART_LINES).toBe(50);
  });
});

describe("maxLineQuantity", () => {
  it("is the stock when stock is below the per-line limit", () => {
    expect(maxLineQuantity(3)).toBe(3);
  });

  it("is the per-line limit when stock is higher", () => {
    expect(maxLineQuantity(200)).toBe(MAX_QUANTITY_PER_LINE);
  });
});

describe("planAddToCart", () => {
  it("appends a line to an empty cart", () => {
    expect(planAddToCart([], "TS-M", 2, 20)).toEqual({ ok: true, action: "append", quantity: 2 });
  });

  it("appends a line next to other SKUs", () => {
    const plan = planAddToCart([{ sku: "TS-S", quantity: 4 }], "TS-M", 1, 20);
    expect(plan).toEqual({ ok: true, action: "append", quantity: 1 });
  });

  it("adds to the existing line of the same SKU", () => {
    const plan = planAddToCart([{ sku: "TS-M", quantity: 3 }], "TS-M", 2, 20);
    expect(plan).toEqual({ ok: true, action: "increment", quantity: 5 });
  });

  it("allows a line to reach the per-line limit exactly", () => {
    const plan = planAddToCart([{ sku: "TS-M", quantity: 7 }], "TS-M", 3, 20);
    expect(plan).toEqual({ ok: true, action: "increment", quantity: 10 });
  });

  it("refuses a total above the per-line limit", () => {
    const plan = planAddToCart([{ sku: "TS-M", quantity: 7 }], "TS-M", 4, 20);
    expect(plan).toEqual({ ok: false, reason: "line-limit-reached" });
  });

  it("refuses a first add above the per-line limit", () => {
    expect(planAddToCart([], "TS-M", 11, 20)).toEqual({ ok: false, reason: "line-limit-reached" });
  });

  it("refuses a variant with no stock", () => {
    expect(planAddToCart([], "TS-M", 1, 0)).toEqual({ ok: false, reason: "out-of-stock" });
  });

  it("allows a total equal to the stock", () => {
    const plan = planAddToCart([{ sku: "TS-M", quantity: 2 }], "TS-M", 1, 3);
    expect(plan).toEqual({ ok: true, action: "increment", quantity: 3 });
  });

  it("refuses a total above the stock, counting what is already in the cart", () => {
    const plan = planAddToCart([{ sku: "TS-M", quantity: 2 }], "TS-M", 2, 3);
    expect(plan).toEqual({ ok: false, reason: "insufficient-stock" });
  });

  it("reports the per-line limit rather than stock when both are exceeded", () => {
    const plan = planAddToCart([{ sku: "TS-M", quantity: 9 }], "TS-M", 2, 3);
    expect(plan).toEqual({ ok: false, reason: "line-limit-reached" });
  });

  it("refuses a new line when the cart is full", () => {
    expect(planAddToCart(fullCart, "TS-M", 1, 20)).toEqual({ ok: false, reason: "cart-full" });
  });

  it("still adds to an existing line when the cart is full", () => {
    const plan = planAddToCart(fullCart, "SKU-0", 1, 20);
    expect(plan).toEqual({ ok: true, action: "increment", quantity: 2 });
  });

  it("allows the last free line to be taken", () => {
    const plan = planAddToCart(fullCart.slice(1), "TS-M", 1, 20);
    expect(plan).toEqual({ ok: true, action: "append", quantity: 1 });
  });
});

describe("countCartItems", () => {
  it("is zero for an empty cart", () => {
    expect(countCartItems([])).toBe(0);
  });

  it("sums the units of every line", () => {
    expect(
      countCartItems([
        { sku: "TS-S", quantity: 4 },
        { sku: "TS-M", quantity: 1 },
      ]),
    ).toBe(5);
  });
});

describe("cartItemCount", () => {
  it.each([
    ["there is no cart", null],
    ["the read returned nothing", undefined],
    ["the cart has no items field", {}],
    ["the items field is null", { items: null }],
    ["the cart is empty", { items: [] }],
  ])("is zero when %s", (_label, cart) => {
    expect(cartItemCount(cart)).toBe(0);
  });

  it("counts units, not lines: 2 t-shirts and 1 pair of socks make 3", () => {
    expect(cartItemCount({ items: [{ quantity: 2 }, { quantity: 1 }] })).toBe(3);
  });

  it("sums a single line's quantity", () => {
    expect(cartItemCount({ items: [{ quantity: MAX_QUANTITY_PER_LINE }] })).toBe(
      MAX_QUANTITY_PER_LINE,
    );
  });

  it("sums every line of a full cart", () => {
    const items = Array.from({ length: MAX_CART_LINES }, () => ({
      quantity: MAX_QUANTITY_PER_LINE,
    }));
    expect(cartItemCount({ items })).toBe(MAX_CART_LINES * MAX_QUANTITY_PER_LINE);
  });

  it("never yields a negative or fractional total from a malformed document", () => {
    const total = cartItemCount({
      items: [{ quantity: 2 }, { quantity: -5 }, { quantity: 1.5 }, { quantity: "3" }, {}],
    });
    expect(Number.isSafeInteger(total)).toBe(true);
    expect(total).toBeGreaterThanOrEqual(0);
  });
});

describe("checkLineQuantity", () => {
  it.each([
    ["one unit with plenty of stock", 1, 20],
    ["the per-line limit with plenty of stock", MAX_QUANTITY_PER_LINE, 200],
    ["a quantity equal to the stock", 3, 3],
  ])("allows %s", (_label, quantity, stock) => {
    expect(checkLineQuantity(quantity, stock)).toEqual({ ok: true });
  });

  it("refuses a quantity one above the stock", () => {
    expect(checkLineQuantity(4, 3)).toEqual({ ok: false, reason: "insufficient-stock" });
  });

  it("allows lowering a line that is above the stock once the new quantity fits", () => {
    // The line held 7 while only 3 are left: the new quantity replaces the old one.
    expect(checkLineQuantity(2, 3)).toEqual({ ok: true });
  });

  it.each([
    ["no stock", 0],
    ["a negative stock", -2],
    ["a stock that is not a number", Number.NaN],
  ])("treats %s as out of stock", (_label, stock) => {
    expect(checkLineQuantity(1, stock)).toEqual({ ok: false, reason: "out-of-stock" });
  });

  it("reports the per-line limit rather than stock when both are exceeded", () => {
    expect(checkLineQuantity(MAX_QUANTITY_PER_LINE + 1, 3)).toEqual({
      ok: false,
      reason: "line-limit-reached",
    });
  });

  it("reports the per-line limit one above it even with plenty of stock", () => {
    expect(checkLineQuantity(MAX_QUANTITY_PER_LINE + 1, 200)).toEqual({
      ok: false,
      reason: "line-limit-reached",
    });
  });

  it.each([
    ["zero", 0],
    ["a negative quantity", -1],
    ["a fractional quantity", 1.5],
    ["NaN", Number.NaN],
    ["Infinity", Infinity],
  ])("refuses %s as invalid input", (_label, quantity) => {
    expect(checkLineQuantity(quantity, 20)).toEqual({ ok: false, reason: "invalid-input" });
  });

  it("carries no stock count in any answer", () => {
    for (const [quantity, stock] of [
      [1, 0],
      [4, 3],
      [11, 3],
      [0, 3],
    ]) {
      expect(Object.keys(checkLineQuantity(quantity, stock)).sort()).toEqual(["ok", "reason"]);
    }
  });
});
