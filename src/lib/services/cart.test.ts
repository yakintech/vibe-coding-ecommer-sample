import { beforeEach, describe, expect, it, vi } from "vitest";

const { connectDB, productFindOne, cartFindOne, cartFindOneAndUpdate } = vi.hoisted(() => ({
  connectDB: vi.fn(),
  productFindOne: vi.fn(),
  cartFindOne: vi.fn(),
  cartFindOneAndUpdate: vi.fn(),
}));

vi.mock("@/lib/db/connect", () => ({ connectDB }));
vi.mock("@/lib/db/models/product", () => ({ ProductModel: { findOne: productFindOne } }));
vi.mock("@/lib/db/models/cart", () => ({
  CartModel: { findOne: cartFindOne, findOneAndUpdate: cartFindOneAndUpdate },
}));

import { MAX_CART_LINES } from "@/lib/cart";
import { addToCart, getCartItemCount } from "./cart";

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
