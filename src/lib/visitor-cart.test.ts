import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const { connection, readGuestId, writeGuestId, getCartView, addToCart } = vi.hoisted(() => ({
  connection: vi.fn(),
  readGuestId: vi.fn(),
  writeGuestId: vi.fn(),
  getCartView: vi.fn(),
  addToCart: vi.fn(),
}));

vi.mock("next/server", () => ({ connection }));
vi.mock("@/lib/cart-session", () => ({ readGuestId, writeGuestId }));
vi.mock("@/lib/services/cart", () => ({ getCartView, addToCart }));

import type { CartView } from "@/lib/cart-view";
import { readVisitorCart } from "./visitor-cart";

const GUEST_ID = "3f0c2a4e-9b1d-4c7a-8e2f-5a6b7c8d9e0f";
const EMPTY: CartView = {
  lines: [],
  subtotal: 0,
  shipping: 0,
  total: 0,
  freeShippingRemaining: null,
  itemCount: 0,
  hasIssues: false,
};

let consoleError: ReturnType<typeof vi.spyOn>;

beforeEach(() => {
  vi.resetAllMocks();
  consoleError = vi.spyOn(console, "error").mockImplementation(() => {});
});

afterEach(() => {
  consoleError.mockRestore();
});

describe("readVisitorCart", () => {
  it("shows an empty cart to a visitor without a cart cookie, creating nothing", async () => {
    readGuestId.mockResolvedValue(null);

    expect(await readVisitorCart()).toStrictEqual(EMPTY);
    expect(connection).toHaveBeenCalledOnce();
    expect(getCartView).not.toHaveBeenCalled();
    expect(addToCart).not.toHaveBeenCalled();
    expect(writeGuestId).not.toHaveBeenCalled();
  });

  it("reads the cart of the guest id from the cookie only", async () => {
    const view: CartView = {
      ...EMPTY,
      itemCount: 1,
      subtotal: 19990,
      shipping: 4990,
      total: 24980,
      freeShippingRemaining: 55010,
    };
    readGuestId.mockResolvedValue(GUEST_ID);
    getCartView.mockResolvedValue(view);

    expect(await readVisitorCart()).toBe(view);
    expect(getCartView).toHaveBeenCalledOnce();
    expect(getCartView).toHaveBeenCalledWith({ guestId: GUEST_ID });
    expect(writeGuestId).not.toHaveBeenCalled();
  });

  it("waits for the request before reading the cookie", async () => {
    const order: string[] = [];
    connection.mockImplementation(async () => {
      order.push("connection");
    });
    readGuestId.mockImplementation(async () => {
      order.push("cookie");
      return null;
    });

    await readVisitorCart();
    expect(order).toEqual(["connection", "cookie"]);
  });

  it("fails instead of showing an empty cart when the read throws", async () => {
    readGuestId.mockResolvedValue(GUEST_ID);
    const error = Object.assign(
      new Error(`find failed for guestId "${GUEST_ID}" on mongodb://app:s3cret@db.internal/ecommerce`),
      { name: "MongoServerError", code: 96 },
    );
    getCartView.mockRejectedValue(error);

    const failure = await readVisitorCart().then(
      () => null,
      (thrown: unknown) => thrown,
    );

    expect(failure).toBeInstanceOf(Error);
    expect(failure).not.toBe(error);
    const message = (failure as Error).message;
    expect(message).not.toContain(GUEST_ID);
    expect(message).not.toContain("mongodb://");
  });

  it("logs only the error's name and code, never its message or the cart id", async () => {
    readGuestId.mockResolvedValue(GUEST_ID);
    getCartView.mockRejectedValue(
      Object.assign(
        new Error(`find failed for guestId "${GUEST_ID}" on mongodb://app:s3cret@db.internal/ecommerce`),
        { name: "MongoServerError", code: 96 },
      ),
    );

    await expect(readVisitorCart()).rejects.toThrow();

    expect(consoleError).toHaveBeenCalledOnce();
    const logged = consoleError.mock.calls[0].map(String).join(" ");
    expect(JSON.parse(logged)).toStrictEqual({
      event: "cart.view.failed",
      errorName: "MongoServerError",
      errorCode: 96,
    });
    expect(logged).not.toContain(GUEST_ID);
    expect(logged).not.toContain("find failed");
    expect(logged).not.toContain("s3cret");
  });

  it("does not log a failed read when there was no cookie to read with", async () => {
    readGuestId.mockResolvedValue(null);

    await readVisitorCart();
    expect(consoleError).not.toHaveBeenCalled();
  });
});
