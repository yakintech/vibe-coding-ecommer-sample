import { beforeEach, describe, expect, it, vi } from "vitest";

const { connectDB, productFindOne, productFind, cartFindOne, cartFindOneAndUpdate } = vi.hoisted(() => ({
  connectDB: vi.fn(),
  productFindOne: vi.fn(),
  productFind: vi.fn(),
  cartFindOne: vi.fn(),
  cartFindOneAndUpdate: vi.fn(),
}));

vi.mock("@/lib/db/connect", () => ({ connectDB }));
vi.mock("@/lib/db/models/product", () => ({
  ProductModel: { findOne: productFindOne, find: productFind },
}));
vi.mock("@/lib/db/models/cart", () => ({
  CartModel: { findOne: cartFindOne, findOneAndUpdate: cartFindOneAndUpdate },
}));

import { MAX_CART_LINES, MAX_QUANTITY_PER_LINE } from "@/lib/cart";
import {
  addToCart,
  getCartItemCount,
  getCartView,
  removeCartLine,
  setCartLineQuantity,
} from "./cart";

const guest = { guestId: "3f0c2a4e-9b1d-4c7a-8e2f-5a6b7c8d9e0f" };
const productId = { toString: () => "65f000000000000000000001" };
const SKU = "TS-BASIC-SIYAH-M";

/** A Mongoose query stand-in: `.select().lean()` resolves to (or rejects with) the outcome. */
function query(outcome: unknown) {
  const chain = {
    select: () => chain,
    lean: () => (outcome instanceof Error ? Promise.reject(outcome) : Promise.resolve(outcome)),
  };
  return chain;
}

function duplicateKeyError() {
  return Object.assign(new Error("E11000 duplicate key error"), { code: 11000 });
}

function productWithStock(stock: number) {
  return {
    _id: productId,
    variants: [
      { sku: "TS-BASIC-SIYAH-S", stock: 99 },
      { sku: SKU, stock },
    ],
  };
}

function expectNoCartWrite() {
  expect(cartFindOneAndUpdate).not.toHaveBeenCalled();
}

beforeEach(() => {
  vi.resetAllMocks();
  productFindOne.mockReturnValue(query(productWithStock(20)));
});

describe("addToCart input", () => {
  it.each([
    ["a zero quantity", { sku: SKU, quantity: 0 }],
    ["a negative quantity", { sku: SKU, quantity: -1 }],
    ["a fractional quantity", { sku: SKU, quantity: 1.5 }],
    ["a quantity above the per-line limit", { sku: SKU, quantity: 11 }],
    ["an operator object as SKU", { sku: { $ne: null }, quantity: 1 }],
    ["a missing SKU", { quantity: 1 }],
    ["no input at all", undefined],
  ])("rejects %s without touching the database", async (_label, input) => {
    expect(await addToCart(guest, input)).toEqual({ ok: false, reason: "invalid-input" });
    expect(connectDB).not.toHaveBeenCalled();
    expect(productFindOne).not.toHaveBeenCalled();
    expectNoCartWrite();
  });

  it("rejects a malformed guest id without touching the database", async () => {
    const owner = { guestId: { $ne: null } as unknown as string };
    expect(await addToCart(owner, { sku: SKU, quantity: 1 })).toEqual({
      ok: false,
      reason: "invalid-input",
    });
    expect(connectDB).not.toHaveBeenCalled();
  });

  it("does not handle member carts yet and fails closed", async () => {
    await expect(
      addToCart({ userId: "65f000000000000000000002" }, { sku: SKU, quantity: 1 }),
    ).rejects.toThrow();
    expectNoCartWrite();
  });
});

describe("addToCart product lookup", () => {
  it("looks the variant up by SKU among active products only", async () => {
    cartFindOneAndUpdate.mockReturnValue(query({ items: [{ sku: SKU, quantity: 1 }] }));

    await addToCart(guest, { sku: ` ${SKU} `, quantity: 1 });

    expect(connectDB).toHaveBeenCalledOnce();
    expect(productFindOne).toHaveBeenCalledWith({ "variants.sku": SKU, isActive: true });
  });

  it("rejects an unknown SKU or inactive product and leaves the cart alone", async () => {
    productFindOne.mockReturnValue(query(null));

    expect(await addToCart(guest, { sku: "YOK", quantity: 1 })).toEqual({
      ok: false,
      reason: "not-found",
    });
    expectNoCartWrite();
  });

  it("rejects when the matched product does not hold that exact SKU", async () => {
    productFindOne.mockReturnValue(query({ _id: productId, variants: [{ sku: "OTHER", stock: 5 }] }));

    expect(await addToCart(guest, { sku: SKU, quantity: 1 })).toEqual({
      ok: false,
      reason: "not-found",
    });
    expectNoCartWrite();
  });

  it("rejects a variant with no stock and leaves the cart alone", async () => {
    productFindOne.mockReturnValue(query(productWithStock(0)));

    expect(await addToCart(guest, { sku: SKU, quantity: 1 })).toEqual({
      ok: false,
      reason: "out-of-stock",
    });
    expectNoCartWrite();
  });

  it("rejects a quantity above the stock and leaves the cart alone", async () => {
    productFindOne.mockReturnValue(query(productWithStock(2)));

    expect(await addToCart(guest, { sku: SKU, quantity: 3 })).toEqual({
      ok: false,
      reason: "insufficient-stock",
    });
    expectNoCartWrite();
  });
});

describe("addToCart writes", () => {
  it("creates the cart with the line when the guest has none", async () => {
    cartFindOneAndUpdate
      .mockReturnValueOnce(query(null)) // no line to raise
      .mockReturnValueOnce(query({ items: [{ sku: SKU, quantity: 2 }] })); // upserted

    const result = await addToCart(guest, { sku: SKU, quantity: 2 });

    expect(result).toEqual({ ok: true, itemCount: 2 });
    expect(cartFindOneAndUpdate).toHaveBeenCalledTimes(2);
    expect(cartFindOneAndUpdate).toHaveBeenLastCalledWith(
      {
        guestId: guest.guestId,
        "items.sku": { $ne: SKU },
        [`items.${MAX_CART_LINES - 1}`]: { $exists: false },
      },
      { $push: { items: { productId, sku: SKU, quantity: 2 } } },
      { returnDocument: "after", upsert: true },
    );
    expect(cartFindOne).not.toHaveBeenCalled();
  });

  it("raises the existing line in one conditional update and opens no new line", async () => {
    cartFindOneAndUpdate.mockReturnValueOnce(
      query({
        items: [
          { sku: "TS-BASIC-SIYAH-S", quantity: 1 },
          { sku: SKU, quantity: 5 },
        ],
      }),
    );

    const result = await addToCart(guest, { sku: SKU, quantity: 2 });

    expect(result).toEqual({ ok: true, itemCount: 6 });
    expect(cartFindOneAndUpdate).toHaveBeenCalledOnce();
    expect(cartFindOneAndUpdate).toHaveBeenCalledWith(
      { guestId: guest.guestId, items: { $elemMatch: { sku: SKU, quantity: { $lte: 8 } } } },
      { $inc: { "items.$.quantity": 2 } },
      { returnDocument: "after" },
    );
  });

  it("caps the line at the stock when stock is below the per-line limit", async () => {
    productFindOne.mockReturnValue(query(productWithStock(4)));
    cartFindOneAndUpdate.mockReturnValueOnce(query({ items: [{ sku: SKU, quantity: 4 }] }));

    await addToCart(guest, { sku: SKU, quantity: 1 });

    expect(cartFindOneAndUpdate.mock.calls[0][0]).toEqual({
      guestId: guest.guestId,
      items: { $elemMatch: { sku: SKU, quantity: { $lte: 3 } } },
    });
  });

  it("never sends a price, and takes the product id from the database", async () => {
    cartFindOneAndUpdate
      .mockReturnValueOnce(query(null))
      .mockReturnValueOnce(query({ items: [{ sku: SKU, quantity: 1 }] }));

    await addToCart(guest, { sku: SKU, quantity: 1, price: 1, productId: "attacker-chosen" });

    const pushed = cartFindOneAndUpdate.mock.calls[1][1].$push.items;
    expect(pushed).toEqual({ productId, sku: SKU, quantity: 1 });
  });

  it("returns only the item count, not the cart document or stock", async () => {
    cartFindOneAndUpdate.mockReturnValueOnce(
      query({ _id: "cart-id", guestId: guest.guestId, items: [{ sku: SKU, quantity: 3 }] }),
    );

    expect(await addToCart(guest, { sku: SKU, quantity: 1 })).toEqual({ ok: true, itemCount: 3 });
  });
});

describe("addToCart rejections after the writes do not apply", () => {
  it("reports the per-line limit when the line would exceed 10", async () => {
    cartFindOneAndUpdate
      .mockReturnValueOnce(query(null))
      .mockReturnValueOnce(query(duplicateKeyError()));
    cartFindOne.mockReturnValue(query({ items: [{ sku: SKU, quantity: 9 }] }));

    expect(await addToCart(guest, { sku: SKU, quantity: 2 })).toEqual({
      ok: false,
      reason: "line-limit-reached",
    });
    expect(cartFindOne).toHaveBeenCalledWith({ guestId: guest.guestId });
    expect(cartFindOneAndUpdate).toHaveBeenCalledTimes(2);
  });

  it("reports insufficient stock when cart plus request exceed the stock", async () => {
    productFindOne.mockReturnValue(query(productWithStock(3)));
    cartFindOneAndUpdate
      .mockReturnValueOnce(query(null))
      .mockReturnValueOnce(query(duplicateKeyError()));
    cartFindOne.mockReturnValue(query({ items: [{ sku: SKU, quantity: 2 }] }));

    expect(await addToCart(guest, { sku: SKU, quantity: 2 })).toEqual({
      ok: false,
      reason: "insufficient-stock",
    });
  });

  it("reports a full cart when a new line would be the 51st", async () => {
    const items = Array.from({ length: MAX_CART_LINES }, (_, index) => ({
      sku: `SKU-${index}`,
      quantity: 1,
    }));
    cartFindOneAndUpdate
      .mockReturnValueOnce(query(null))
      .mockReturnValueOnce(query(duplicateKeyError()));
    cartFindOne.mockReturnValue(query({ items }));

    expect(await addToCart(guest, { sku: SKU, quantity: 1 })).toEqual({
      ok: false,
      reason: "cart-full",
    });
  });
});

describe("addToCart under concurrency", () => {
  it("retries when another request creates the cart first", async () => {
    cartFindOneAndUpdate
      .mockReturnValueOnce(query(null)) // attempt 1: no line to raise
      .mockReturnValueOnce(query(duplicateKeyError())) // attempt 1: lost the create race
      .mockReturnValueOnce(query(null)) // attempt 2: still no line for this SKU
      .mockReturnValueOnce(
        query({
          items: [
            { sku: "TS-BASIC-SIYAH-S", quantity: 1 },
            { sku: SKU, quantity: 1 },
          ],
        }),
      ); // attempt 2: appended
    cartFindOne.mockReturnValue(query({ items: [{ sku: "TS-BASIC-SIYAH-S", quantity: 1 }] }));

    expect(await addToCart(guest, { sku: SKU, quantity: 1 })).toEqual({ ok: true, itemCount: 2 });
    expect(cartFindOneAndUpdate).toHaveBeenCalledTimes(4);
  });

  it("raises the line on retry when another request added the same SKU first", async () => {
    cartFindOneAndUpdate
      .mockReturnValueOnce(query(null))
      .mockReturnValueOnce(query(duplicateKeyError()))
      .mockReturnValueOnce(query({ items: [{ sku: SKU, quantity: 2 }] }));
    cartFindOne.mockReturnValue(query({ items: [{ sku: SKU, quantity: 1 }] }));

    expect(await addToCart(guest, { sku: SKU, quantity: 1 })).toEqual({ ok: true, itemCount: 2 });
    expect(cartFindOneAndUpdate).toHaveBeenCalledTimes(3);
  });

  it("gives up with an error instead of reporting success when the cart keeps changing", async () => {
    cartFindOneAndUpdate.mockImplementation((filter: Record<string, unknown>) =>
      query("items.sku" in filter ? duplicateKeyError() : null),
    );
    cartFindOne.mockReturnValue(query({ items: [] }));

    await expect(addToCart(guest, { sku: SKU, quantity: 1 })).rejects.toThrow();
    expect(cartFindOneAndUpdate).toHaveBeenCalledTimes(6);
  });

  it("does not swallow database errors other than a duplicate key", async () => {
    cartFindOneAndUpdate
      .mockReturnValueOnce(query(null))
      .mockReturnValueOnce(query(new Error("connection lost")));

    await expect(addToCart(guest, { sku: SKU, quantity: 1 })).rejects.toThrow("connection lost");
    expect(cartFindOne).not.toHaveBeenCalled();
  });
});

describe("getCartItemCount", () => {
  /** Like `query`, but records the `.select()` projection and whether `.lean()` was used. */
  function spiedQuery(outcome: unknown) {
    const select = vi.fn();
    const lean = vi.fn(() =>
      outcome instanceof Error ? Promise.reject(outcome) : Promise.resolve(outcome),
    );
    const chain = {
      select: (projection: unknown) => {
        select(projection);
        return chain;
      },
      lean,
    };
    return { chain, select, lean };
  }

  function expectNoWrite() {
    expect(cartFindOneAndUpdate).not.toHaveBeenCalled();
    expect(productFindOne).not.toHaveBeenCalled();
  }

  it("is zero when the guest has no cart, and creates none", async () => {
    cartFindOne.mockReturnValue(query(null));

    expect(await getCartItemCount(guest)).toBe(0);
    expect(connectDB).toHaveBeenCalledOnce();
    expect(cartFindOne).toHaveBeenCalledWith({ guestId: guest.guestId });
    expectNoWrite();
  });

  it("is zero for an empty cart", async () => {
    cartFindOne.mockReturnValue(query({ items: [] }));

    expect(await getCartItemCount(guest)).toBe(0);
    expectNoWrite();
  });

  it("sums units across lines: 2 t-shirts and 1 pair of socks make 3", async () => {
    cartFindOne.mockReturnValue(
      query({
        items: [
          { sku: "TS-BASIC-SIYAH-M", quantity: 2 },
          { sku: "SK-CIZGILI-36-40", quantity: 1 },
        ],
      }),
    );

    expect(await getCartItemCount(guest)).toBe(3);
    expectNoWrite();
  });

  it("filters by the owner's guest id only, and reads a lean document", async () => {
    const spied = spiedQuery({ items: [{ quantity: 4 }] });
    cartFindOne.mockReturnValue(spied.chain);

    expect(await getCartItemCount(guest)).toBe(4);
    expect(cartFindOne).toHaveBeenCalledOnce();
    expect(cartFindOne).toHaveBeenCalledWith({ guestId: guest.guestId });
    expect(spied.select).toHaveBeenCalledWith({ _id: 0, "items.quantity": 1 });
    expect(spied.lean).toHaveBeenCalledOnce();
  });

  it("returns a plain number and nothing of the cart document", async () => {
    cartFindOne.mockReturnValue(
      query({ _id: "cart-id", guestId: guest.guestId, items: [{ sku: SKU, quantity: 2 }] }),
    );

    const count = await getCartItemCount(guest);
    expect(typeof count).toBe("number");
    expect(count).toBe(2);
  });

  it.each([
    ["an operator object", { $ne: null }],
    ["a regex operator", { $regex: ".*" }],
    ["an empty string", ""],
    ["a too short id", "abc"],
    ["an id with characters we never issue", "3f0c2a4e 9b1d/4c7a.8e2f"],
    ["a number", 42],
    ["undefined", undefined],
  ])("treats %s as no cart without touching the database", async (_label, guestId) => {
    expect(await getCartItemCount({ guestId: guestId as unknown as string })).toBe(0);
    expect(connectDB).not.toHaveBeenCalled();
    expect(cartFindOne).not.toHaveBeenCalled();
    expectNoWrite();
  });

  it("does not handle member carts yet and fails closed", async () => {
    await expect(getCartItemCount({ userId: "65f000000000000000000002" })).rejects.toThrow();
    expect(cartFindOne).not.toHaveBeenCalled();
    expectNoWrite();
  });

  it("passes a database error on instead of reporting an empty cart", async () => {
    cartFindOne.mockReturnValue(query(new Error("connection lost")));

    await expect(getCartItemCount(guest)).rejects.toThrow("connection lost");
    expectNoWrite();
  });

  it("passes a connection error on without querying", async () => {
    connectDB.mockRejectedValue(new Error("server selection timed out"));

    await expect(getCartItemCount(guest)).rejects.toThrow();
    expect(cartFindOne).not.toHaveBeenCalled();
  });
});

describe("getCartView", () => {
  const TSHIRT_ID = "65f000000000000000000001";
  const SOCKS_ID = "65f000000000000000000002";
  const oid = (id: string) => ({ toString: () => id });

  function storedTshirt(overrides: Record<string, unknown> = {}) {
    return {
      _id: oid(TSHIRT_ID),
      name: "Basic Tişört",
      slug: "basic-tisort",
      images: ["/img/basic-1.jpg"],
      basePrice: 19990,
      isActive: true,
      variants: [
        { sku: "TS-BASIC-SIYAH-M", color: "Siyah", size: "M", stock: 10 },
        { sku: "TS-BASIC-BEYAZ-L", color: "Beyaz", size: "L", stock: 10, price: 24990 },
      ],
      ...overrides,
    };
  }

  function storedSocks(overrides: Record<string, unknown> = {}) {
    return {
      _id: oid(SOCKS_ID),
      name: "Çizgili Çorap",
      slug: "cizgili-corap",
      images: ["/img/corap.jpg"],
      basePrice: 4990,
      isActive: true,
      variants: [{ sku: "SK-CIZGILI-36-40", color: "Lacivert", size: "36-40", stock: 0 }],
      ...overrides,
    };
  }

  function expectNoWrite() {
    expect(cartFindOneAndUpdate).not.toHaveBeenCalled();
  }

  function productQueryIds(): string[] {
    const filter = productFind.mock.calls[0][0] as { _id: { $in: unknown[] } };
    return filter._id.$in.map((id) => String(id));
  }

  it("prices two variants of one product as two lines with the right subtotal", async () => {
    cartFindOne.mockReturnValue(
      query({
        items: [
          { productId: oid(TSHIRT_ID), sku: "TS-BASIC-SIYAH-M", quantity: 2 },
          { productId: oid(TSHIRT_ID), sku: "TS-BASIC-BEYAZ-L", quantity: 1 },
        ],
      }),
    );
    productFind.mockReturnValue(query([storedTshirt()]));

    const view = await getCartView(guest);

    expect(view.lines.map((line) => [line.sku, line.status, line.unitPrice, line.lineTotal])).toEqual([
      ["TS-BASIC-SIYAH-M", "available", 19990, 39980],
      ["TS-BASIC-BEYAZ-L", "available", 24990, 24990],
    ]);
    expect(view.subtotal).toBe(64970);
    expect(view.itemCount).toBe(3);
    expect(view.hasIssues).toBe(false);
    expectNoWrite();
  });

  it("filters the cart by the guest id and reads lean documents", async () => {
    const cartQuery = spiedCartQuery({
      items: [{ productId: oid(TSHIRT_ID), sku: "TS-BASIC-SIYAH-M", quantity: 1 }],
    });
    cartFindOne.mockReturnValue(cartQuery.chain);
    const productQuery = spiedCartQuery([storedTshirt()]);
    productFind.mockReturnValue(productQuery.chain);

    await getCartView(guest);

    expect(connectDB).toHaveBeenCalledOnce();
    expect(cartFindOne).toHaveBeenCalledOnce();
    expect(cartFindOne).toHaveBeenCalledWith({ guestId: guest.guestId });
    expect(cartQuery.lean).toHaveBeenCalledOnce();
    expect(productQuery.lean).toHaveBeenCalledOnce();
  });

  it("asks for each product in the cart once, inactive ones included", async () => {
    cartFindOne.mockReturnValue(
      query({
        items: [
          { productId: oid(TSHIRT_ID), sku: "TS-BASIC-SIYAH-M", quantity: 1 },
          { productId: oid(SOCKS_ID), sku: "SK-CIZGILI-36-40", quantity: 1 },
          { productId: oid(TSHIRT_ID), sku: "TS-BASIC-BEYAZ-L", quantity: 1 },
        ],
      }),
    );
    productFind.mockReturnValue(query([storedTshirt(), storedSocks()]));

    await getCartView(guest);

    expect(productFind).toHaveBeenCalledOnce();
    const filter = productFind.mock.calls[0][0] as Record<string, unknown>;
    // Only the id list: an `isActive` condition would hide lines instead of marking them.
    expect(Object.keys(filter)).toEqual(["_id"]);
    expect(Object.keys(filter._id as object)).toEqual(["$in"]);
    expect(productQueryIds()).toEqual([TSHIRT_ID, SOCKS_ID]);
  });

  it("shows a line of an inactive product as unavailable instead of dropping it", async () => {
    cartFindOne.mockReturnValue(
      query({
        items: [
          { productId: oid(TSHIRT_ID), sku: "TS-BASIC-SIYAH-M", quantity: 1 },
          { productId: oid(SOCKS_ID), sku: "SK-CIZGILI-36-40", quantity: 2 },
        ],
      }),
    );
    productFind.mockReturnValue(query([storedTshirt({ isActive: false }), storedSocks()]));

    const view = await getCartView(guest);

    expect(view.lines.map((line) => line.status)).toEqual(["unavailable", "out-of-stock"]);
    expect(view.lines[0]).toMatchObject({ unitPrice: null, lineTotal: null, slug: null });
    expect(view.lines[1]).toMatchObject({ unitPrice: 4990, lineTotal: null });
    expect(view.subtotal).toBe(0);
    expect(view.itemCount).toBe(3);
    expect(view.hasIssues).toBe(true);
  });

  it("shows a line whose product was deleted as unavailable", async () => {
    cartFindOne.mockReturnValue(
      query({ items: [{ productId: oid(TSHIRT_ID), sku: "TS-BASIC-SIYAH-M", quantity: 1 }] }),
    );
    productFind.mockReturnValue(query([]));

    const view = await getCartView(guest);

    expect(view.lines).toHaveLength(1);
    expect(view.lines[0]).toMatchObject({ status: "unavailable", name: null, unitPrice: null });
    expect(view.subtotal).toBe(0);
    expectNoWrite();
  });

  it("returns a plain view with no stock, product id or cart document fields", async () => {
    cartFindOne.mockReturnValue(
      query({
        _id: "cart-id",
        guestId: guest.guestId,
        items: [{ productId: oid(TSHIRT_ID), sku: "TS-BASIC-SIYAH-M", quantity: 1 }],
      }),
    );
    productFind.mockReturnValue(query([storedTshirt()]));

    const view = await getCartView(guest);

    expect(structuredClone(view)).toStrictEqual(view);
    expect(Object.keys(view).sort()).toEqual([
      "freeShippingRemaining",
      "hasIssues",
      "itemCount",
      "lines",
      "shipping",
      "subtotal",
      "total",
    ]);
    const serialized = JSON.stringify(view);
    expect(serialized).not.toMatch(/"stock"\s*:/);
    expect(serialized).not.toContain(TSHIRT_ID);
    expect(serialized).not.toContain(guest.guestId);
    expect(serialized).not.toContain("cart-id");
  });

  it.each([
    ["no cart", null],
    ["a cart without items", { items: [] }],
    ["a cart document missing its items", {}],
  ])("is an empty cart for %s, without a product query or a write", async (_label, cart) => {
    cartFindOne.mockReturnValue(query(cart));

    expect(await getCartView(guest)).toStrictEqual({
      lines: [],
      subtotal: 0,
      shipping: 0,
      total: 0,
      freeShippingRemaining: null,
      itemCount: 0,
      hasIssues: false,
    });
    expect(productFind).not.toHaveBeenCalled();
    expectNoWrite();
  });

  it.each([
    ["an operator object", { $ne: null }],
    ["a regex operator", { $regex: ".*" }],
    ["an empty string", ""],
    ["a too short id", "abc"],
    ["an id with characters we never issue", "3f0c2a4e 9b1d/4c7a.8e2f"],
    ["a number", 42],
    ["undefined", undefined],
  ])("treats %s as no cart without touching the database", async (_label, guestId) => {
    expect(await getCartView({ guestId: guestId as unknown as string })).toStrictEqual({
      lines: [],
      subtotal: 0,
      shipping: 0,
      total: 0,
      freeShippingRemaining: null,
      itemCount: 0,
      hasIssues: false,
    });
    expect(connectDB).not.toHaveBeenCalled();
    expect(cartFindOne).not.toHaveBeenCalled();
    expect(productFind).not.toHaveBeenCalled();
    expectNoWrite();
  });

  it("does not handle member carts yet and fails closed", async () => {
    await expect(getCartView({ userId: "65f000000000000000000002" })).rejects.toThrow();
    expect(connectDB).not.toHaveBeenCalled();
    expect(cartFindOne).not.toHaveBeenCalled();
    expect(productFind).not.toHaveBeenCalled();
  });

  it("passes a cart read error on instead of reporting an empty cart", async () => {
    cartFindOne.mockReturnValue(query(new Error("connection lost")));

    await expect(getCartView(guest)).rejects.toThrow("connection lost");
    expect(productFind).not.toHaveBeenCalled();
    expectNoWrite();
  });

  it("passes a product read error on instead of reporting the lines as unavailable", async () => {
    cartFindOne.mockReturnValue(
      query({ items: [{ productId: oid(TSHIRT_ID), sku: "TS-BASIC-SIYAH-M", quantity: 1 }] }),
    );
    productFind.mockReturnValue(query(new Error("connection lost")));

    await expect(getCartView(guest)).rejects.toThrow("connection lost");
    expectNoWrite();
  });

  it("passes a connection error on without querying", async () => {
    connectDB.mockRejectedValue(new Error("server selection timed out"));

    await expect(getCartView(guest)).rejects.toThrow();
    expect(cartFindOne).not.toHaveBeenCalled();
  });
});

/** `.select().lean()` stand-in that records whether `.lean()` was used. */
function spiedCartQuery(outcome: unknown) {
  const lean = vi.fn(() => Promise.resolve(outcome));
  const chain = { select: () => chain, lean };
  return { chain, lean };
}

const HOSTILE_GUEST_IDS = [
  ["an operator object", { $ne: null }],
  ["a regex operator", { $regex: ".*" }],
  ["an empty string", ""],
  ["a too short id", "abc"],
  ["an id with characters we never issue", "3f0c2a4e 9b1d/4c7a.8e2f"],
  ["a number", 42],
  ["undefined", undefined],
] as const;

const OTHER_GUEST_ID = "99999999-aaaa-4bbb-8ccc-dddddddddddd";

/** The owner's cart holds a line for the SKU asked about. */
function ownLineFound() {
  cartFindOne.mockReturnValue(query({ _id: "cart-id" }));
}

/** The filter of the ownership lookup: the owner's cart, narrowed to the SKU. */
function expectOwnershipLookup(sku: string) {
  expect(cartFindOne).toHaveBeenCalledOnce();
  expect(cartFindOne).toHaveBeenCalledWith({ guestId: guest.guestId, "items.sku": sku });
}

describe("setCartLineQuantity input", () => {
  it.each([
    ["a zero quantity", { sku: SKU, quantity: 0 }],
    ["a negative quantity", { sku: SKU, quantity: -1 }],
    ["a fractional quantity", { sku: SKU, quantity: 1.5 }],
    ["a quantity one above the per-line limit", { sku: SKU, quantity: MAX_QUANTITY_PER_LINE + 1 }],
    ["a quantity sent as text", { sku: SKU, quantity: "2" }],
    ["a missing quantity", { sku: SKU }],
    ["an operator object as SKU", { sku: { $ne: null }, quantity: 1 }],
    ["an operator object as quantity", { sku: SKU, quantity: { $gt: 0 } }],
    ["a missing SKU", { quantity: 1 }],
    ["no input at all", undefined],
  ])("rejects %s without touching the database", async (_label, input) => {
    expect(await setCartLineQuantity(guest, input)).toStrictEqual({
      ok: false,
      reason: "invalid-input",
    });
    expect(connectDB).not.toHaveBeenCalled();
    expect(cartFindOne).not.toHaveBeenCalled();
    expect(productFindOne).not.toHaveBeenCalled();
    expectNoCartWrite();
  });

  it.each(HOSTILE_GUEST_IDS)(
    "treats a guest id that is %s as not in the cart, without touching the database",
    async (_label, guestId) => {
      expect(
        await setCartLineQuantity({ guestId: guestId as unknown as string }, { sku: SKU, quantity: 1 }),
      ).toStrictEqual({ ok: false, reason: "not-in-cart" });
      expect(connectDB).not.toHaveBeenCalled();
      expect(cartFindOne).not.toHaveBeenCalled();
      expect(productFindOne).not.toHaveBeenCalled();
      expectNoCartWrite();
    },
  );

  it("does not handle member carts yet and fails closed", async () => {
    await expect(
      setCartLineQuantity({ userId: "65f000000000000000000002" }, { sku: SKU, quantity: 1 }),
    ).rejects.toThrow();
    expect(connectDB).not.toHaveBeenCalled();
    expectNoCartWrite();
  });
});

describe("setCartLineQuantity ownership check", () => {
  it("looks the line up in the owner's cart by guest id and trimmed SKU before the catalog", async () => {
    ownLineFound();
    cartFindOneAndUpdate.mockReturnValue(query({ items: [{ sku: SKU, quantity: 2 }] }));

    await setCartLineQuantity(guest, { sku: ` ${SKU} `, quantity: 2 });

    expectOwnershipLookup(SKU);
    expect(cartFindOne.mock.invocationCallOrder[0]).toBeLessThan(
      productFindOne.mock.invocationCallOrder[0],
    );
  });

  it("answers not in cart when the owner has no cart or no line for the SKU, without looking at the catalog or writing", async () => {
    cartFindOne.mockReturnValue(query(null));

    expect(await setCartLineQuantity(guest, { sku: SKU, quantity: 1 })).toStrictEqual({
      ok: false,
      reason: "not-in-cart",
    });
    expectOwnershipLookup(SKU);
    expect(productFindOne).not.toHaveBeenCalled();
    expectNoCartWrite();
  });

  it.each([
    ["an unknown or inactive product", null],
    ["a variant with no stock", productWithStock(0)],
    ["a variant with less stock than asked", productWithStock(1)],
  ])(
    "does not reveal %s for a SKU outside the owner's cart: the answer is not in cart",
    async (_label, product) => {
      cartFindOne.mockReturnValue(query(null));
      productFindOne.mockReturnValue(query(product));

      expect(await setCartLineQuantity(guest, { sku: SKU, quantity: 2 })).toStrictEqual({
        ok: false,
        reason: "not-in-cart",
      });
      expect(productFindOne).not.toHaveBeenCalled();
      expectNoCartWrite();
    },
  );

  it("checks a socks line in the owner's cart by its numbered size SKU", async () => {
    const socks = "CR-SPOR-BEYAZ-36-40";
    cartFindOne.mockReturnValue(query(null));

    expect(await setCartLineQuantity(guest, { sku: socks, quantity: 1 })).toStrictEqual({
      ok: false,
      reason: "not-in-cart",
    });
    expectOwnershipLookup(socks);
    expect(productFindOne).not.toHaveBeenCalled();
  });

  it("filters the lookup by the owner's guest id, never one from the input", async () => {
    cartFindOne.mockReturnValue(query(null));

    await setCartLineQuantity(guest, { sku: SKU, quantity: 1, guestId: OTHER_GUEST_ID });

    expectOwnershipLookup(SKU);
    expect(JSON.stringify(cartFindOne.mock.calls)).not.toContain(OTHER_GUEST_ID);
  });

  it("passes an ownership lookup error on without looking at the catalog or writing", async () => {
    cartFindOne.mockReturnValue(query(new Error("connection lost")));

    await expect(setCartLineQuantity(guest, { sku: SKU, quantity: 1 })).rejects.toThrow(
      "connection lost",
    );
    expect(productFindOne).not.toHaveBeenCalled();
    expectNoCartWrite();
  });
});

describe("setCartLineQuantity product lookup", () => {
  beforeEach(ownLineFound);

  it("looks the variant up by the trimmed SKU among active products only", async () => {
    cartFindOneAndUpdate.mockReturnValue(query({ items: [{ sku: SKU, quantity: 2 }] }));

    await setCartLineQuantity(guest, { sku: ` ${SKU} `, quantity: 2 });

    expect(connectDB).toHaveBeenCalledOnce();
    expect(productFindOne).toHaveBeenCalledOnce();
    expect(productFindOne).toHaveBeenCalledWith({ "variants.sku": SKU, isActive: true });
  });

  it("refuses a SKU of an inactive, deleted or unknown product and writes nothing", async () => {
    productFindOne.mockReturnValue(query(null));

    expect(await setCartLineQuantity(guest, { sku: SKU, quantity: 1 })).toStrictEqual({
      ok: false,
      reason: "not-found",
    });
    expectNoCartWrite();
  });

  it("refuses when the matched product does not hold that exact SKU", async () => {
    productFindOne.mockReturnValue(query({ variants: [{ sku: "OTHER", stock: 5 }] }));

    expect(await setCartLineQuantity(guest, { sku: SKU, quantity: 1 })).toStrictEqual({
      ok: false,
      reason: "not-found",
    });
    expectNoCartWrite();
  });

  it("refuses a variant with no stock and writes nothing", async () => {
    productFindOne.mockReturnValue(query(productWithStock(0)));

    expect(await setCartLineQuantity(guest, { sku: SKU, quantity: 1 })).toStrictEqual({
      ok: false,
      reason: "out-of-stock",
    });
    expectNoCartWrite();
  });

  it("refuses a quantity one above the stock and writes nothing", async () => {
    productFindOne.mockReturnValue(query(productWithStock(3)));

    expect(await setCartLineQuantity(guest, { sku: SKU, quantity: 4 })).toStrictEqual({
      ok: false,
      reason: "insufficient-stock",
    });
    expectNoCartWrite();
  });

  it("passes a product read error on instead of reporting success, and writes nothing", async () => {
    productFindOne.mockReturnValue(query(new Error("connection lost")));

    await expect(setCartLineQuantity(guest, { sku: SKU, quantity: 1 })).rejects.toThrow(
      "connection lost",
    );
    expectNoCartWrite();
  });

  it("passes a connection error on without querying", async () => {
    connectDB.mockRejectedValue(new Error("server selection timed out"));

    await expect(setCartLineQuantity(guest, { sku: SKU, quantity: 1 })).rejects.toThrow();
    expect(cartFindOne).not.toHaveBeenCalled();
    expect(productFindOne).not.toHaveBeenCalled();
    expectNoCartWrite();
  });
});

describe("setCartLineQuantity writes", () => {
  beforeEach(ownLineFound);

  it("sets the line to the new quantity in one update filtered by the owner and the SKU, without upsert", async () => {
    cartFindOneAndUpdate.mockReturnValue(
      query({
        items: [
          { sku: "TS-BASIC-SIYAH-S", quantity: 1 },
          { sku: SKU, quantity: 4 },
        ],
      }),
    );

    const result = await setCartLineQuantity(guest, { sku: SKU, quantity: 4 });

    expect(result).toStrictEqual({ ok: true, itemCount: 5 });
    expect(cartFindOneAndUpdate).toHaveBeenCalledOnce();
    expect(cartFindOneAndUpdate).toHaveBeenCalledWith(
      { guestId: guest.guestId, "items.sku": SKU },
      { $set: { "items.$.quantity": 4 } },
      { returnDocument: "after" },
    );
    // The only read of the cart is the ownership lookup; the write decides nothing from it.
    expectOwnershipLookup(SKU);
  });

  it("sets a socks line by its numbered size SKU", async () => {
    const socks = "CR-SPOR-BEYAZ-36-40";
    productFindOne.mockReturnValue(query({ variants: [{ sku: socks, stock: 5 }] }));
    cartFindOneAndUpdate.mockReturnValue(query({ items: [{ sku: socks, quantity: 5 }] }));

    expect(await setCartLineQuantity(guest, { sku: socks, quantity: 5 })).toStrictEqual({
      ok: true,
      itemCount: 5,
    });
    expect(cartFindOneAndUpdate.mock.calls[0][0]).toStrictEqual({
      guestId: guest.guestId,
      "items.sku": socks,
    });
  });

  it("allows a quantity equal to the stock", async () => {
    productFindOne.mockReturnValue(query(productWithStock(3)));
    cartFindOneAndUpdate.mockReturnValue(query({ items: [{ sku: SKU, quantity: 3 }] }));

    expect(await setCartLineQuantity(guest, { sku: SKU, quantity: 3 })).toStrictEqual({
      ok: true,
      itemCount: 3,
    });
  });

  it("allows the per-line limit when the stock is higher", async () => {
    cartFindOneAndUpdate.mockReturnValue(
      query({ items: [{ sku: SKU, quantity: MAX_QUANTITY_PER_LINE }] }),
    );

    await setCartLineQuantity(guest, { sku: SKU, quantity: MAX_QUANTITY_PER_LINE });

    expect(cartFindOneAndUpdate.mock.calls[0][1]).toStrictEqual({
      $set: { "items.$.quantity": MAX_QUANTITY_PER_LINE },
    });
  });

  it("lowers a line that is above the stock once the new quantity fits", async () => {
    productFindOne.mockReturnValue(query(productWithStock(3)));
    cartFindOneAndUpdate.mockReturnValue(query({ items: [{ sku: SKU, quantity: 2 }] }));

    expect(await setCartLineQuantity(guest, { sku: SKU, quantity: 2 })).toStrictEqual({
      ok: true,
      itemCount: 2,
    });
    // Replaces, never adds to, what the line held.
    expect(cartFindOneAndUpdate.mock.calls[0][1]).toStrictEqual({ $set: { "items.$.quantity": 2 } });
  });

  it("answers not in cart and creates nothing when the line is removed between the lookup and the write", async () => {
    cartFindOneAndUpdate.mockReturnValue(query(null));

    expect(await setCartLineQuantity(guest, { sku: SKU, quantity: 1 })).toStrictEqual({
      ok: false,
      reason: "not-in-cart",
    });
    expect(cartFindOneAndUpdate).toHaveBeenCalledOnce();
    const options = cartFindOneAndUpdate.mock.calls[0][2] as Record<string, unknown>;
    expect(options.upsert).toBeUndefined();
  });

  it("ignores a guest id, price or product id in the input: only the owner's cart and the quantity are used", async () => {
    cartFindOneAndUpdate.mockReturnValue(query({ items: [{ sku: SKU, quantity: 2 }] }));

    await setCartLineQuantity(guest, {
      sku: SKU,
      quantity: 2,
      guestId: OTHER_GUEST_ID,
      userId: "65f000000000000000000002",
      price: 1,
      productId: "attacker-chosen",
    });

    expect(cartFindOneAndUpdate).toHaveBeenCalledWith(
      { guestId: guest.guestId, "items.sku": SKU },
      { $set: { "items.$.quantity": 2 } },
      { returnDocument: "after" },
    );
    expect(JSON.stringify(cartFindOneAndUpdate.mock.calls)).not.toContain(OTHER_GUEST_ID);
    expect(JSON.stringify(cartFindOneAndUpdate.mock.calls)).not.toContain("attacker-chosen");
  });

  it("returns only the item count, not the cart document or the stock", async () => {
    cartFindOneAndUpdate.mockReturnValue(
      query({ _id: "cart-id", guestId: guest.guestId, items: [{ sku: SKU, quantity: 3 }] }),
    );

    const result = await setCartLineQuantity(guest, { sku: SKU, quantity: 3 });

    expect(result).toStrictEqual({ ok: true, itemCount: 3 });
    expect(structuredClone(result)).toStrictEqual(result);
  });

  it("passes a write error on instead of reporting success", async () => {
    cartFindOneAndUpdate.mockReturnValue(query(new Error("connection lost")));

    await expect(setCartLineQuantity(guest, { sku: SKU, quantity: 1 })).rejects.toThrow(
      "connection lost",
    );
  });
});

describe("removeCartLine", () => {
  it("pulls the line in one update filtered by the owner and the SKU, without upsert", async () => {
    cartFindOneAndUpdate.mockReturnValue(query({ items: [{ sku: "TS-BASIC-SIYAH-S", quantity: 2 }] }));

    const result = await removeCartLine(guest, { sku: ` ${SKU} ` });

    expect(result).toStrictEqual({ ok: true, itemCount: 2 });
    expect(connectDB).toHaveBeenCalledOnce();
    expect(cartFindOneAndUpdate).toHaveBeenCalledOnce();
    expect(cartFindOneAndUpdate).toHaveBeenCalledWith(
      { guestId: guest.guestId, "items.sku": SKU },
      { $pull: { items: { sku: SKU } } },
      { returnDocument: "after" },
    );
    expect(cartFindOne).not.toHaveBeenCalled();
  });

  it("removes a line without looking at the product, so an inactive or deleted one can go", async () => {
    productFindOne.mockReturnValue(query(null));
    cartFindOneAndUpdate.mockReturnValue(query({ items: [] }));

    expect(await removeCartLine(guest, { sku: SKU })).toStrictEqual({ ok: true, itemCount: 0 });
    expect(productFindOne).not.toHaveBeenCalled();
    expect(productFind).not.toHaveBeenCalled();
  });

  it("removes a socks line by its numbered size SKU", async () => {
    cartFindOneAndUpdate.mockReturnValue(query({ items: [] }));

    await removeCartLine(guest, { sku: "CR-SPOR-BEYAZ-36-40" });

    expect(cartFindOneAndUpdate.mock.calls[0][1]).toStrictEqual({
      $pull: { items: { sku: "CR-SPOR-BEYAZ-36-40" } },
    });
  });

  it("answers not in cart and creates nothing when the guest has no cart or no line for the SKU", async () => {
    cartFindOneAndUpdate.mockReturnValue(query(null));

    expect(await removeCartLine(guest, { sku: SKU })).toStrictEqual({
      ok: false,
      reason: "not-in-cart",
    });
    expect(cartFindOneAndUpdate).toHaveBeenCalledOnce();
    const options = cartFindOneAndUpdate.mock.calls[0][2] as Record<string, unknown>;
    expect(options.upsert).toBeUndefined();
  });

  it("ignores a guest id, quantity or product id in the input", async () => {
    cartFindOneAndUpdate.mockReturnValue(query({ items: [] }));

    await removeCartLine(guest, {
      sku: SKU,
      guestId: OTHER_GUEST_ID,
      quantity: 3,
      productId: "attacker-chosen",
    });

    expect(cartFindOneAndUpdate).toHaveBeenCalledWith(
      { guestId: guest.guestId, "items.sku": SKU },
      { $pull: { items: { sku: SKU } } },
      { returnDocument: "after" },
    );
    expect(JSON.stringify(cartFindOneAndUpdate.mock.calls)).not.toContain(OTHER_GUEST_ID);
  });

  it.each([
    ["an operator object as SKU", { sku: { $ne: null } }],
    ["a regex operator as SKU", { sku: { $regex: ".*" } }],
    ["an empty SKU", { sku: "  " }],
    ["an overlong SKU", { sku: "A".repeat(65) }],
    ["a missing SKU", {}],
    ["no input at all", undefined],
  ])("rejects %s without touching the database", async (_label, input) => {
    expect(await removeCartLine(guest, input)).toStrictEqual({ ok: false, reason: "invalid-input" });
    expect(connectDB).not.toHaveBeenCalled();
    expectNoCartWrite();
  });

  it.each(HOSTILE_GUEST_IDS)(
    "treats a guest id that is %s as not in the cart, without touching the database",
    async (_label, guestId) => {
      expect(
        await removeCartLine({ guestId: guestId as unknown as string }, { sku: SKU }),
      ).toStrictEqual({ ok: false, reason: "not-in-cart" });
      expect(connectDB).not.toHaveBeenCalled();
      expectNoCartWrite();
    },
  );

  it("does not handle member carts yet and fails closed", async () => {
    await expect(removeCartLine({ userId: "65f000000000000000000002" }, { sku: SKU })).rejects.toThrow();
    expect(connectDB).not.toHaveBeenCalled();
    expectNoCartWrite();
  });

  it("returns only the item count, not the cart document", async () => {
    cartFindOneAndUpdate.mockReturnValue(
      query({ _id: "cart-id", guestId: guest.guestId, items: [{ sku: "OTHER", quantity: 1 }] }),
    );

    const result = await removeCartLine(guest, { sku: SKU });

    expect(result).toStrictEqual({ ok: true, itemCount: 1 });
    expect(structuredClone(result)).toStrictEqual(result);
  });

  it("passes a write error on instead of reporting success", async () => {
    cartFindOneAndUpdate.mockReturnValue(query(new Error("connection lost")));

    await expect(removeCartLine(guest, { sku: SKU })).rejects.toThrow("connection lost");
  });

  it("passes a connection error on without querying", async () => {
    connectDB.mockRejectedValue(new Error("server selection timed out"));

    await expect(removeCartLine(guest, { sku: SKU })).rejects.toThrow();
    expectNoCartWrite();
  });
});
