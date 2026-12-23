import { describe, expect, it } from "vitest";
import { SHIPPING } from "./pricing";
import {
  emptyCartView,
  toCartView,
  type CartViewItemSource,
  type CartViewLine,
  type CartViewProductSource,
} from "./cart-view";

const TSHIRT_ID = "65f000000000000000000001";
const SOCKS_ID = "65f000000000000000000002";

function oid(id: string) {
  return { toString: () => id };
}

function tshirt(overrides: Partial<CartViewProductSource> = {}): CartViewProductSource {
  return {
    _id: oid(TSHIRT_ID),
    name: "Basic Tişört",
    slug: "basic-tisort",
    images: ["/img/basic-1.jpg", "/img/basic-2.jpg"],
    basePrice: 19990,
    isActive: true,
    variants: [
      { sku: "TS-BASIC-SIYAH-M", color: "Siyah", size: "M", stock: 10 },
      { sku: "TS-BASIC-BEYAZ-XXL", color: "Beyaz", size: "XXL", stock: 10, price: 24990 },
    ],
    ...overrides,
  };
}

function socks(overrides: Partial<CartViewProductSource> = {}): CartViewProductSource {
  return {
    _id: oid(SOCKS_ID),
    name: "Çizgili Çorap",
    slug: "cizgili-corap",
    images: ["/img/corap.jpg"],
    basePrice: 4990,
    isActive: true,
    variants: [{ sku: "SK-CIZGILI-36-40", color: "Lacivert", size: "36-40", stock: 5 }],
    ...overrides,
  };
}

function item(productId: string, sku: string, quantity: unknown): CartViewItemSource {
  return { productId: oid(productId), sku, quantity };
}

/** A product whose only variant has the given stock and price. */
function singleVariantProduct(variant: { stock: number; price?: number | null }, basePrice = 19990) {
  return tshirt({
    basePrice,
    variants: [{ sku: "TS-BASIC-SIYAH-M", color: "Siyah", size: "M", ...variant }],
  });
}

function onlyLine(products: CartViewProductSource[], quantity: unknown = 1): CartViewLine {
  const view = toCartView([item(TSHIRT_ID, "TS-BASIC-SIYAH-M", quantity)], products);
  expect(view.lines).toHaveLength(1);
  return view.lines[0];
}

describe("emptyCartView", () => {
  it("has no lines, zero totals and shipping, no free-shipping note, no items and no issues", () => {
    expect(emptyCartView()).toStrictEqual({
      lines: [],
      subtotal: 0,
      shipping: 0,
      total: 0,
      freeShippingRemaining: null,
      itemCount: 0,
      hasIssues: false,
    });
  });

  it("returns a fresh object each time", () => {
    const first = emptyCartView();
    first.lines.push({} as CartViewLine);
    expect(emptyCartView().lines).toEqual([]);
  });
});

describe("toCartView pricing", () => {
  it("gives a cart with two different variants two lines and the right subtotal", () => {
    const view = toCartView(
      [item(TSHIRT_ID, "TS-BASIC-SIYAH-M", 2), item(TSHIRT_ID, "TS-BASIC-BEYAZ-XXL", 1)],
      [tshirt()],
    );

    expect(view.lines).toStrictEqual([
      {
        sku: "TS-BASIC-SIYAH-M",
        quantity: 2,
        name: "Basic Tişört",
        slug: "basic-tisort",
        image: "/img/basic-1.jpg",
        color: "Siyah",
        size: "M",
        status: "available",
        unitPrice: 19990,
        lineTotal: 39980,
      },
      {
        sku: "TS-BASIC-BEYAZ-XXL",
        quantity: 1,
        name: "Basic Tişört",
        slug: "basic-tisort",
        image: "/img/basic-1.jpg",
        color: "Beyaz",
        size: "XXL",
        status: "available",
        unitPrice: 24990,
        lineTotal: 24990,
      },
    ]);
    expect(view.subtotal).toBe(64970);
    expect(view.itemCount).toBe(3);
    expect(view.hasIssues).toBe(false);
  });

  it("prices t-shirt and socks lines from their own products", () => {
    const view = toCartView(
      [item(TSHIRT_ID, "TS-BASIC-SIYAH-M", 1), item(SOCKS_ID, "SK-CIZGILI-36-40", 3)],
      [socks(), tshirt()],
    );

    expect(view.lines.map((line) => [line.sku, line.size, line.unitPrice, line.lineTotal])).toEqual([
      ["TS-BASIC-SIYAH-M", "M", 19990, 19990],
      ["SK-CIZGILI-36-40", "36-40", 4990, 14970],
    ]);
    expect(view.subtotal).toBe(34960);
    expect(view.itemCount).toBe(4);
  });

  it("uses the new price when the product's price changes between reads", () => {
    const items = [item(TSHIRT_ID, "TS-BASIC-SIYAH-M", 2)];

    expect(toCartView(items, [tshirt({ basePrice: 19990 })]).subtotal).toBe(39980);
    const after = toCartView(items, [tshirt({ basePrice: 14990 })]);
    expect(after.lines[0].unitPrice).toBe(14990);
    expect(after.lines[0].lineTotal).toBe(29980);
    expect(after.subtotal).toBe(29980);
  });

  it("uses the new variant price when the variant's own price changes", () => {
    const items = [item(TSHIRT_ID, "TS-BASIC-SIYAH-M", 1)];
    expect(onlyLine([singleVariantProduct({ stock: 5, price: 21990 })]).unitPrice).toBe(21990);
    expect(toCartView(items, [singleVariantProduct({ stock: 5, price: 17990 })]).subtotal).toBe(17990);
  });

  it.each([
    ["no price field", {}],
    ["a null price", { price: null }],
  ])("falls back to the base price for a variant with %s", (_label, price) => {
    const line = onlyLine([singleVariantProduct({ stock: 5, ...price }, 15990)], 2);
    expect(line.status).toBe("available");
    expect(line.unitPrice).toBe(15990);
    expect(line.lineTotal).toBe(31980);
  });

  it("keeps a variant priced at 0 at 0 instead of falling back to the base price", () => {
    const view = toCartView(
      [item(TSHIRT_ID, "TS-BASIC-SIYAH-M", 3)],
      [singleVariantProduct({ stock: 5, price: 0 }, 19990)],
    );
    expect(view.lines[0].status).toBe("available");
    expect(view.lines[0].unitPrice).toBe(0);
    expect(view.lines[0].lineTotal).toBe(0);
    expect(view.subtotal).toBe(0);
  });

  it("accepts a base price of 0 for a variant without its own price", () => {
    const line = onlyLine([singleVariantProduct({ stock: 5 }, 0)]);
    expect(line.status).toBe("available");
    expect(line.unitPrice).toBe(0);
  });

  it.each([
    ["a negative variant price", { stock: 5, price: -100 }, 19990],
    ["a fractional variant price", { stock: 5, price: 199.9 }, 19990],
    ["a negative base price", { stock: 5 }, -1],
    ["a fractional base price", { stock: 5 }, 199.9],
    ["a NaN variant price", { stock: 5, price: Number.NaN }, 19990],
  ])("marks a line with %s as unavailable and leaves it out of the subtotal", (_l, variant, base) => {
    const view = toCartView(
      [item(TSHIRT_ID, "TS-BASIC-SIYAH-M", 1)],
      [singleVariantProduct(variant, base)],
    );
    expect(view.lines[0]).toMatchObject({
      status: "unavailable",
      unitPrice: null,
      lineTotal: null,
      slug: "basic-tisort",
    });
    expect(view.subtotal).toBe(0);
    expect(view.hasIssues).toBe(true);
  });

  it("keeps every amount a whole number of kuruş", () => {
    const view = toCartView(
      [item(TSHIRT_ID, "TS-BASIC-SIYAH-M", 7), item(SOCKS_ID, "SK-CIZGILI-36-40", 3)],
      [tshirt({ basePrice: 19999 }), socks({ basePrice: 4999 })],
    );
    expect(view.subtotal).toBe(19999 * 7 + 4999 * 3);
    expect(Number.isInteger(view.subtotal)).toBe(true);
    for (const line of view.lines) {
      expect(Number.isInteger(line.lineTotal)).toBe(true);
    }
  });
});

describe("toCartView line status", () => {
  it("is available when the stock equals the quantity", () => {
    const line = onlyLine([singleVariantProduct({ stock: 3 })], 3);
    expect(line.status).toBe("available");
    expect(line.lineTotal).toBe(59970);
  });

  it("is insufficient-stock when the quantity is one more than the stock, priced at the cart quantity", () => {
    const view = toCartView(
      [item(TSHIRT_ID, "TS-BASIC-SIYAH-M", 4)],
      [singleVariantProduct({ stock: 3 })],
    );
    expect(view.lines[0]).toMatchObject({
      status: "insufficient-stock",
      quantity: 4,
      unitPrice: 19990,
      lineTotal: 79960,
    });
    expect(view.subtotal).toBe(79960);
    expect(view.hasIssues).toBe(true);
  });

  it("is insufficient-stock for socks too", () => {
    const view = toCartView([item(SOCKS_ID, "SK-CIZGILI-36-40", 6)], [socks()]);
    expect(view.lines[0]).toMatchObject({
      status: "insufficient-stock",
      size: "36-40",
      lineTotal: 29940,
    });
  });

  it.each([
    ["zero stock", 0],
    ["negative stock", -2],
    ["fractional stock", 2.5],
    ["NaN stock", Number.NaN],
  ])("is out-of-stock with %s: unit price shown, no line total, not in the subtotal", (_l, stock) => {
    const view = toCartView(
      [item(TSHIRT_ID, "TS-BASIC-SIYAH-M", 1), item(SOCKS_ID, "SK-CIZGILI-36-40", 1)],
      [singleVariantProduct({ stock }), socks()],
    );
    expect(view.lines[0]).toMatchObject({
      status: "out-of-stock",
      unitPrice: 19990,
      lineTotal: null,
      slug: "basic-tisort",
      name: "Basic Tişört",
      color: "Siyah",
      size: "M",
    });
    expect(view.subtotal).toBe(4990);
    expect(view.itemCount).toBe(2);
    expect(view.hasIssues).toBe(true);
  });

  it("is out-of-stock for a sold-out socks variant", () => {
    const view = toCartView(
      [item(SOCKS_ID, "SK-CIZGILI-36-40", 2)],
      [socks({ variants: [{ sku: "SK-CIZGILI-36-40", color: "Lacivert", size: "36-40", stock: 0 }] })],
    );
    expect(view.lines[0]).toMatchObject({ status: "out-of-stock", unitPrice: 4990, lineTotal: null });
    expect(view.subtotal).toBe(0);
  });

  it.each([
    ["isActive false", { isActive: false }],
    ["isActive null", { isActive: null }],
    ["no isActive field", { isActive: undefined }],
  ])("is unavailable for an inactive product (%s): no price, no slug", (_l, overrides) => {
    const view = toCartView(
      [item(TSHIRT_ID, "TS-BASIC-SIYAH-M", 2), item(SOCKS_ID, "SK-CIZGILI-36-40", 1)],
      [tshirt(overrides), socks()],
    );
    expect(view.lines[0]).toMatchObject({
      status: "unavailable",
      unitPrice: null,
      lineTotal: null,
      slug: null,
    });
    expect(view.subtotal).toBe(4990);
    expect(view.itemCount).toBe(3);
    expect(view.hasIssues).toBe(true);
  });

  it("treats a truthy isActive that is not true as inactive", () => {
    const product = tshirt({ isActive: "true" as unknown as boolean });
    expect(onlyLine([product])).toMatchObject({ status: "unavailable", slug: null });
  });

  it("is unavailable with no name, price or slug when the product was deleted", () => {
    const view = toCartView(
      [item(TSHIRT_ID, "TS-BASIC-SIYAH-M", 2), item(SOCKS_ID, "SK-CIZGILI-36-40", 1)],
      [socks()],
    );
    expect(view.lines[0]).toStrictEqual({
      sku: "TS-BASIC-SIYAH-M",
      quantity: 2,
      name: null,
      slug: null,
      image: null,
      color: null,
      size: null,
      status: "unavailable",
      unitPrice: null,
      lineTotal: null,
    });
    expect(view.subtotal).toBe(4990);
    expect(view.itemCount).toBe(3);
    expect(view.hasIssues).toBe(true);
  });

  it("is unavailable with no color, size or price when the variant was removed from the product", () => {
    const view = toCartView([item(TSHIRT_ID, "TS-BASIC-KIRMIZI-S", 1)], [tshirt()]);
    expect(view.lines[0]).toMatchObject({
      sku: "TS-BASIC-KIRMIZI-S",
      status: "unavailable",
      color: null,
      size: null,
      unitPrice: null,
      lineTotal: null,
      slug: "basic-tisort",
    });
    expect(view.subtotal).toBe(0);
  });

  it("is unavailable for a product that has no variants", () => {
    expect(onlyLine([tshirt({ variants: [] })])).toMatchObject({
      status: "unavailable",
      unitPrice: null,
      lineTotal: null,
    });
  });

  it("does not match a variant of another product with the same SKU", () => {
    // The line points at the socks product; the SKU only exists on the t-shirt.
    const view = toCartView([item(SOCKS_ID, "TS-BASIC-SIYAH-M", 1)], [tshirt(), socks()]);
    expect(view.lines[0]).toMatchObject({ status: "unavailable", unitPrice: null });
  });

  it("matches the SKU exactly", () => {
    const view = toCartView([item(TSHIRT_ID, "ts-basic-siyah-m", 1)], [tshirt()]);
    expect(view.lines[0].status).toBe("unavailable");
  });
});

describe("toCartView totals", () => {
  it("is an empty cart for no items", () => {
    expect(toCartView([], [tshirt()])).toStrictEqual(emptyCartView());
  });

  it.each([
    ["zero", 0],
    ["negative", -2],
    ["fractional", 1.5],
    ["a numeric string", "2"],
    ["NaN", Number.NaN],
    ["Infinity", Number.POSITIVE_INFINITY],
    ["null", null],
    ["missing", undefined],
    ["an operator object", { $gt: 0 }],
  ])("leaves out a line whose quantity is %s", (_l, quantity) => {
    const view = toCartView(
      [item(TSHIRT_ID, "TS-BASIC-SIYAH-M", quantity), item(SOCKS_ID, "SK-CIZGILI-36-40", 2)],
      [tshirt(), socks()],
    );
    expect(view.lines.map((line) => line.sku)).toEqual(["SK-CIZGILI-36-40"]);
    expect(view.subtotal).toBe(9980);
    expect(view.itemCount).toBe(2);
    expect(view.hasIssues).toBe(false);
  });

  it("does not flag issues because of a left-out line", () => {
    const view = toCartView([item(TSHIRT_ID, "YOK", 0)], []);
    expect(view).toStrictEqual(emptyCartView());
  });

  it("counts every remaining line's units, whatever its status", () => {
    const view = toCartView(
      [
        item(TSHIRT_ID, "TS-BASIC-SIYAH-M", 2), // available
        item(TSHIRT_ID, "TS-BASIC-BEYAZ-XXL", 4), // insufficient (stock 3)
        item(SOCKS_ID, "SK-CIZGILI-36-40", 1), // out of stock
        item("65f000000000000000000009", "GONE", 5), // deleted product
      ],
      [
        tshirt({
          variants: [
            { sku: "TS-BASIC-SIYAH-M", color: "Siyah", size: "M", stock: 10 },
            { sku: "TS-BASIC-BEYAZ-XXL", color: "Beyaz", size: "XXL", stock: 3, price: 24990 },
          ],
        }),
        socks({ variants: [{ sku: "SK-CIZGILI-36-40", color: "Lacivert", size: "36-40", stock: 0 }] }),
      ],
    );

    expect(view.lines.map((line) => line.status)).toEqual([
      "available",
      "insufficient-stock",
      "out-of-stock",
      "unavailable",
    ]);
    expect(view.itemCount).toBe(12);
    expect(view.subtotal).toBe(19990 * 2 + 24990 * 4);
    expect(view.hasIssues).toBe(true);
  });

  it("keeps the lines in the order of the cart", () => {
    const view = toCartView(
      [
        item(SOCKS_ID, "SK-CIZGILI-36-40", 1),
        item(TSHIRT_ID, "TS-BASIC-BEYAZ-XXL", 1),
        item(TSHIRT_ID, "TS-BASIC-SIYAH-M", 1),
      ],
      [tshirt(), socks()],
    );
    expect(view.lines.map((line) => line.sku)).toEqual([
      "SK-CIZGILI-36-40",
      "TS-BASIC-BEYAZ-XXL",
      "TS-BASIC-SIYAH-M",
    ]);
  });
});

describe("toCartView shipping and order total", () => {
  it("charges shipping for a cart one kuruş below the free-shipping threshold", () => {
    const view = toCartView(
      [item(TSHIRT_ID, "TS-BASIC-SIYAH-M", 1)],
      [singleVariantProduct({ stock: 5 }, SHIPPING.freeThreshold - 1)],
    );
    expect(view).toMatchObject({
      subtotal: 74999,
      shipping: 4990,
      total: 79989,
      freeShippingRemaining: 1,
    });
  });

  it("ships for free at exactly the threshold", () => {
    const view = toCartView(
      [item(TSHIRT_ID, "TS-BASIC-SIYAH-M", 1)],
      [singleVariantProduct({ stock: 5 }, SHIPPING.freeThreshold)],
    );
    expect(view).toMatchObject({
      subtotal: 75000,
      shipping: 0,
      total: 75000,
      freeShippingRemaining: null,
    });
  });

  it.each([
    ["just below the threshold", 24999, { subtotal: 74997, shipping: 4990, total: 79987, freeShippingRemaining: 3 }],
    ["at the threshold", 25000, { subtotal: 75000, shipping: 0, total: 75000, freeShippingRemaining: null }],
  ])("applies the same rule to a socks-only cart %s", (_label, basePrice, totals) => {
    const view = toCartView([item(SOCKS_ID, "SK-CIZGILI-36-40", 3)], [socks({ basePrice })]);
    expect(view.lines[0]).toMatchObject({ status: "available", size: "36-40" });
    expect(view).toMatchObject(totals);
  });

  it("does not let an out-of-stock line count toward free shipping", () => {
    const view = toCartView(
      [item(TSHIRT_ID, "TS-BASIC-SIYAH-M", 1), item(SOCKS_ID, "SK-CIZGILI-36-40", 1)],
      [singleVariantProduct({ stock: 0, price: 80000 }), socks()],
    );
    expect(view.lines[0]).toMatchObject({ status: "out-of-stock", unitPrice: 80000 });
    expect(view).toMatchObject({
      subtotal: 4990,
      shipping: 4990,
      total: 9980,
      freeShippingRemaining: 70010,
    });
  });

  it("does not let a line of an inactive product count toward free shipping", () => {
    const view = toCartView(
      [item(TSHIRT_ID, "TS-BASIC-SIYAH-M", 4), item(SOCKS_ID, "SK-CIZGILI-36-40", 1)],
      [tshirt({ isActive: false }), socks()],
    );
    expect(view).toMatchObject({ subtotal: 4990, shipping: 4990, total: 9980 });
  });

  it("charges no shipping and has no note when no line can be bought, though the lines are shown", () => {
    const view = toCartView(
      [
        item(TSHIRT_ID, "TS-BASIC-SIYAH-M", 2),
        item(SOCKS_ID, "SK-CIZGILI-36-40", 1),
        item("65f000000000000000000009", "GONE", 1),
      ],
      [
        tshirt({ isActive: false }),
        socks({ variants: [{ sku: "SK-CIZGILI-36-40", color: "Lacivert", size: "36-40", stock: 0 }] }),
      ],
    );
    expect(view.lines.map((line) => line.status)).toEqual([
      "unavailable",
      "out-of-stock",
      "unavailable",
    ]);
    expect(view).toMatchObject({
      subtotal: 0,
      shipping: 0,
      total: 0,
      freeShippingRemaining: null,
      itemCount: 4,
      hasIssues: true,
    });
  });

  it("decides shipping on an insufficient-stock line at the cart quantity, not the stock", () => {
    // 3 in stock would be 59970 (below the threshold); 4 in the cart is 79960.
    const view = toCartView(
      [item(TSHIRT_ID, "TS-BASIC-SIYAH-M", 4)],
      [singleVariantProduct({ stock: 3 })],
    );
    expect(view.lines[0].status).toBe("insufficient-stock");
    expect(view).toMatchObject({
      subtotal: 79960,
      shipping: 0,
      total: 79960,
      freeShippingRemaining: null,
    });
  });

  it("charges shipping for a buyable variant priced 0", () => {
    const view = toCartView(
      [item(TSHIRT_ID, "TS-BASIC-SIYAH-M", 2)],
      [singleVariantProduct({ stock: 5, price: 0 }, 19990)],
    );
    expect(view).toMatchObject({
      subtotal: 0,
      shipping: 4990,
      total: 4990,
      freeShippingRemaining: 75000,
    });
  });

  it("keeps total = subtotal + shipping for a mixed cart", () => {
    const view = toCartView(
      [item(TSHIRT_ID, "TS-BASIC-SIYAH-M", 2), item(SOCKS_ID, "SK-CIZGILI-36-40", 3)],
      [tshirt(), socks()],
    );
    expect(view).toMatchObject({
      subtotal: 54950,
      shipping: 4990,
      total: 59940,
      freeShippingRemaining: 20050,
    });
  });

  it("fails instead of totalling a line whose total leaves the safe integer range", () => {
    expect(() =>
      toCartView(
        [item(TSHIRT_ID, "TS-BASIC-SIYAH-M", 2)],
        [singleVariantProduct({ stock: 5 }, Number.MAX_SAFE_INTEGER)],
      ),
    ).toThrow(RangeError);
  });

  it("fails instead of totalling a subtotal that leaves the safe integer range", () => {
    const half = Math.floor(Number.MAX_SAFE_INTEGER / 2) + 1;
    expect(() =>
      toCartView(
        [item(TSHIRT_ID, "TS-BASIC-SIYAH-M", 1), item(SOCKS_ID, "SK-CIZGILI-36-40", 1)],
        [singleVariantProduct({ stock: 5 }, half), socks({ basePrice: half })],
      ),
    ).toThrow(RangeError);
  });
});

describe("toCartView output shape", () => {
  const view = toCartView(
    [
      item(TSHIRT_ID, "TS-BASIC-SIYAH-M", 2),
      item(SOCKS_ID, "SK-CIZGILI-36-40", 9),
      item("65f000000000000000000009", "GONE", 1),
    ],
    [tshirt(), socks()],
  );

  it("is plain and serializable", () => {
    expect(structuredClone(view)).toStrictEqual(view);
    expect(JSON.parse(JSON.stringify(view))).toStrictEqual(view);
  });

  it("carries no stock count, product id or document id on any line", () => {
    for (const line of view.lines) {
      expect(Object.keys(line).sort()).toEqual(
        [
          "color",
          "image",
          "lineTotal",
          "name",
          "quantity",
          "size",
          "sku",
          "slug",
          "status",
          "unitPrice",
        ].sort(),
      );
    }
    // "insufficient-stock" is a status value, so look for a key, not the word.
    const serialized = JSON.stringify(view);
    expect(serialized).not.toMatch(/"stock"\s*:/);
    expect(serialized).not.toContain(TSHIRT_ID);
    expect(serialized).not.toContain(SOCKS_ID);
  });

  it("takes only the first image", () => {
    expect(view.lines[0].image).toBe("/img/basic-1.jpg");
  });
});
