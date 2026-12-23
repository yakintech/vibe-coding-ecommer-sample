import { inspect } from "node:util";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const {
  cookies,
  cookieGet,
  cookieSet,
  addToCart,
  setCartLineQuantity,
  removeCartLine,
  refresh,
  updateTag,
  revalidateTag,
  revalidatePath,
} = vi.hoisted(() => ({
  cookies: vi.fn(),
  cookieGet: vi.fn(),
  cookieSet: vi.fn(),
  addToCart: vi.fn(),
  setCartLineQuantity: vi.fn(),
  removeCartLine: vi.fn(),
  refresh: vi.fn(),
  updateTag: vi.fn(),
  revalidateTag: vi.fn(),
  revalidatePath: vi.fn(),
}));

vi.mock("next/headers", () => ({ cookies }));
vi.mock("next/cache", () => ({ refresh, updateTag, revalidateTag, revalidatePath }));
vi.mock("@/lib/services/cart", () => ({ addToCart, setCartLineQuantity, removeCartLine }));

import { GUEST_CART_TTL_SECONDS } from "@/lib/cart";
import {
  addToCartMessage,
  CART_ERROR_MESSAGE,
  CART_REMOVE_ERROR_MESSAGE,
  CART_UPDATE_ERROR_MESSAGE,
  removeCartLineMessage,
  setCartLineQuantityMessage,
} from "@/lib/cart-feedback";
import { guestIdSchema } from "@/lib/validators/cart";
import {
  addToCartAction,
  addToCartFormAction,
  removeCartLineAction,
  removeCartLineFormAction,
  setCartLineQuantityAction,
  setCartLineQuantityFormAction,
} from "./cart";

const COOKIE_ID = "3f0c2a4e-9b1d-4c7a-8e2f-5a6b7c8d9e0f";
const ATTACKER_ID = "99999999-aaaa-4bbb-8ccc-dddddddddddd";
const SKU = "TS-BASIC-SIYAH-M";
const SOCKS_SKU = "CR-SPOR-BEYAZ-36-40";

const REASONS = [
  "invalid-input",
  "not-found",
  "out-of-stock",
  "insufficient-stock",
  "line-limit-reached",
  "cart-full",
] as const;

/** The browser's cookies for one test, by name. Values are `unknown` so a test can plant a hostile one. */
let jar: Map<string, unknown>;
const consoleSpies: ReturnType<typeof vi.spyOn>[] = [];

beforeEach(() => {
  vi.resetAllMocks();
  jar = new Map();
  cookieGet.mockImplementation((name: string) =>
    jar.has(name) ? { name, value: jar.get(name) } : undefined,
  );
  cookies.mockResolvedValue({ get: cookieGet, set: cookieSet });
  addToCart.mockResolvedValue({ ok: true, itemCount: 1 });
  setCartLineQuantity.mockResolvedValue({ ok: true, itemCount: 1 });
  removeCartLine.mockResolvedValue({ ok: true, itemCount: 0 });
  consoleSpies.length = 0;
  for (const method of ["log", "info", "warn", "error", "debug"] as const) {
    consoleSpies.push(vi.spyOn(console, method).mockImplementation(() => {}));
  }
});

afterEach(() => {
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

/** Everything written to the server console, with Error objects expanded (message and stack). */
function serverLog(): string {
  return consoleSpies
    .flatMap((spy) => spy.mock.calls as unknown[][])
    .map((args) =>
      args.map((arg) => (typeof arg === "string" ? arg : inspect(arg, { depth: 6 }))).join(" "),
    )
    .join("\n");
}

function cacheCalls(): unknown[][] {
  return [refresh, updateTag, revalidateTag, revalidatePath].flatMap((fn) => fn.mock.calls);
}

/** The guest id the service was called with. */
function ownerGuestId(): string {
  expect(addToCart).toHaveBeenCalledTimes(1);
  const owner: unknown = addToCart.mock.calls[0][0];
  expect(Object.keys(owner as object)).toEqual(["guestId"]);
  return (owner as { guestId: string }).guestId;
}

describe("addToCartAction input", () => {
  it.each([
    ["a zero quantity", { sku: SKU, quantity: 0 }],
    ["a negative quantity", { sku: SKU, quantity: -1 }],
    ["a fractional quantity", { sku: SKU, quantity: 1.5 }],
    ["a quantity sent as text", { sku: SKU, quantity: "2" }],
    ["an operator object as SKU", { sku: { $ne: null }, quantity: 1 }],
    ["an empty SKU", { sku: "   ", quantity: 1 }],
    ["a missing SKU", { quantity: 1 }],
    ["a missing quantity", { sku: SKU }],
    ["a string", "TS-BASIC-SIYAH-M"],
    ["null", null],
    ["no input at all", undefined],
  ])("refuses %s without calling the service or writing a cookie", async (_label, input) => {
    expect(await addToCartAction(input)).toStrictEqual({
      ok: false,
      message: addToCartMessage("invalid-input"),
    });
    expect(addToCart).not.toHaveBeenCalled();
    expect(cookieSet).not.toHaveBeenCalled();
  });

  it("passes only sku and quantity on to the service", async () => {
    jar.set("guestId", COOKIE_ID);
    await addToCartAction({
      sku: SKU,
      quantity: 2,
      price: 1,
      unitPrice: 1,
      productId: "65f000000000000000000001",
      guestId: ATTACKER_ID,
      userId: "65f000000000000000000002",
      stock: 999,
    });
    expect(addToCart).toHaveBeenCalledTimes(1);
    expect(addToCart).toHaveBeenCalledWith({ guestId: COOKIE_ID }, { sku: SKU, quantity: 2 });
  });

  it("takes the cart id from the cookie, never from a guestId in the input", async () => {
    jar.set("guestId", COOKIE_ID);
    await addToCartAction({ sku: SKU, quantity: 1, guestId: ATTACKER_ID });
    expect(ownerGuestId()).toBe(COOKIE_ID);
    expect(cookieSet).toHaveBeenCalledTimes(1);
    expect(cookieSet.mock.calls[0][1]).toBe(COOKIE_ID);
  });

  it("does not adopt a guestId from the input when the visitor has no cookie", async () => {
    await addToCartAction({ sku: SKU, quantity: 1, guestId: ATTACKER_ID });
    expect(ownerGuestId()).not.toBe(ATTACKER_ID);
    expect(cookieSet.mock.calls[0][1]).not.toBe(ATTACKER_ID);
  });

  it.each([
    ["a t-shirt variant", SKU],
    ["a socks variant", SOCKS_SKU],
  ])("forwards the SKU of %s unchanged", async (_label, sku) => {
    jar.set("guestId", COOKIE_ID);
    await addToCartAction({ sku, quantity: 1 });
    expect(addToCart).toHaveBeenCalledWith({ guestId: COOKIE_ID }, { sku, quantity: 1 });
  });
});

describe("addToCartAction guest cookie", () => {
  it("gives a visitor without a cookie a fresh id and stores that same id on success", async () => {
    addToCart.mockResolvedValue({ ok: true, itemCount: 2 });

    expect(await addToCartAction({ sku: SKU, quantity: 2 })).toStrictEqual({
      ok: true,
      itemCount: 2,
    });

    const guestId = ownerGuestId();
    expect(guestIdSchema.safeParse(guestId).success).toBe(true);
    expect(guestId.length * 6).toBeGreaterThanOrEqual(128);
    expect(cookieSet).toHaveBeenCalledTimes(1);
    expect(cookieSet).toHaveBeenCalledWith("guestId", guestId, {
      httpOnly: true,
      secure: false,
      sameSite: "lax",
      path: "/",
      maxAge: GUEST_CART_TTL_SECONDS,
    });
  });

  it("gives two visitors without a cookie different ids", async () => {
    await addToCartAction({ sku: SKU, quantity: 1 });
    await addToCartAction({ sku: SKU, quantity: 1 });
    const [first, second] = addToCart.mock.calls.map(([owner]) => owner.guestId);
    expect(first).not.toBe(second);
  });

  it("sends a second add from the same browser to the same cart and renews the cookie", async () => {
    jar.set("guestId", COOKIE_ID);
    await addToCartAction({ sku: SKU, quantity: 1 });

    expect(ownerGuestId()).toBe(COOKIE_ID);
    expect(cookieSet).toHaveBeenCalledTimes(1);
    expect(cookieSet).toHaveBeenCalledWith("guestId", COOKIE_ID, {
      httpOnly: true,
      secure: false,
      sameSite: "lax",
      path: "/",
      maxAge: GUEST_CART_TTL_SECONDS,
    });
  });

  it.each([
    ["empty", ""],
    ["too short", "abc"],
    ["too long", "a".repeat(500)],
    ["with a forbidden character", "aaaaaaaaaaaaaaaa$ne"],
    ["an operator object", { $ne: null }],
  ])("replaces a cookie value that is %s with a fresh id", async (_label, raw) => {
    jar.set("guestId", raw);
    await addToCartAction({ sku: SKU, quantity: 1 });

    const guestId = ownerGuestId();
    expect(typeof guestId).toBe("string");
    expect(guestId).not.toEqual(raw);
    expect(guestIdSchema.safeParse(guestId).success).toBe(true);
    expect(cookieSet).toHaveBeenCalledTimes(1);
    expect(cookieSet.mock.calls[0][1]).toBe(guestId);
  });

  it("uses the __Host- cookie with Secure in production", async () => {
    vi.stubEnv("NODE_ENV", "production");
    jar.set("__Host-guestId", COOKIE_ID);
    await addToCartAction({ sku: SKU, quantity: 1 });

    expect(ownerGuestId()).toBe(COOKIE_ID);
    expect(cookieSet).toHaveBeenCalledTimes(1);
    expect(cookieSet).toHaveBeenCalledWith("__Host-guestId", COOKIE_ID, {
      httpOnly: true,
      secure: true,
      sameSite: "lax",
      path: "/",
      maxAge: GUEST_CART_TTL_SECONDS,
    });
  });

  it("does not trust an unprefixed guestId cookie in production", async () => {
    vi.stubEnv("NODE_ENV", "production");
    jar.set("guestId", COOKIE_ID);
    await addToCartAction({ sku: SKU, quantity: 1 });
    expect(ownerGuestId()).not.toBe(COOKIE_ID);
  });
});

describe("addToCartAction result", () => {
  it("returns only the item count on success, whatever else the service result carries", async () => {
    jar.set("guestId", COOKIE_ID);
    addToCart.mockResolvedValue({
      ok: true,
      itemCount: 7,
      guestId: COOKIE_ID,
      lines: [{ sku: SKU, quantity: 7 }],
      stock: 12,
    });
    expect(await addToCartAction({ sku: SKU, quantity: 3 })).toStrictEqual({
      ok: true,
      itemCount: 7,
    });
  });

  it("refreshes what shows the cart after a successful add, without the cart id", async () => {
    jar.set("guestId", COOKIE_ID);
    await addToCartAction({ sku: SKU, quantity: 1 });
    expect(cacheCalls().length).toBeGreaterThan(0);
    expect(inspect(cacheCalls())).not.toContain(COOKIE_ID);
  });

  it.each(REASONS)(
    "turns the refusal %s into its message and nothing else, and writes no cookie",
    async (reason) => {
      addToCart.mockResolvedValue({ ok: false, reason, stock: 3, guestId: COOKIE_ID });

      expect(await addToCartAction({ sku: SKU, quantity: 4 })).toStrictEqual({
        ok: false,
        message: addToCartMessage(reason),
      });
      expect(cookieSet).not.toHaveBeenCalled();
    },
  );

  it.each(REASONS)("does not renew an existing cookie on the refusal %s", async (reason) => {
    jar.set("guestId", COOKIE_ID);
    addToCart.mockResolvedValue({ ok: false, reason });
    await addToCartAction({ sku: SKU, quantity: 4 });
    expect(cookieSet).not.toHaveBeenCalled();
  });

  it.each(REASONS)("logs the refusal %s without the cart id", async (reason) => {
    jar.set("guestId", COOKIE_ID);
    addToCart.mockResolvedValue({ ok: false, reason });
    await addToCartAction({ sku: SKU, quantity: 4 });

    expect(serverLog()).toContain(reason);
    expect(serverLog()).not.toContain(COOKIE_ID);
  });

  it("does not log the text sent as SKU when no such variant exists", async () => {
    addToCart.mockResolvedValue({ ok: false, reason: "not-found" });
    await addToCartAction({ sku: "someone@example.com", quantity: 1 });
    expect(serverLog()).toContain("not-found");
    expect(serverLog()).not.toContain("someone@example.com");
  });

  it("logs the SKU of a known variant that was refused", async () => {
    addToCart.mockResolvedValue({ ok: false, reason: "out-of-stock" });
    await addToCartAction({ sku: SKU, quantity: 1 });
    expect(serverLog()).toContain(SKU);
  });

  it("refreshes the current route without invalidating any cache tag or path", async () => {
    await addToCartAction({ sku: SKU, quantity: 1 });
    expect(refresh).toHaveBeenCalledTimes(1);
    expect(updateTag).not.toHaveBeenCalled();
    expect(revalidateTag).not.toHaveBeenCalled();
    expect(revalidatePath).not.toHaveBeenCalled();
  });

  it("logs an invalid input without echoing what was sent", async () => {
    jar.set("guestId", COOKIE_ID);
    await addToCartAction({ sku: "A".repeat(65), quantity: 1, email: "ayse@example.com" });

    expect(serverLog()).toContain("invalid-input");
    expect(serverLog()).not.toContain("A".repeat(65));
    expect(serverLog()).not.toContain("ayse@example.com");
    expect(serverLog()).not.toContain(COOKIE_ID);
  });

  it("does not log the freshly generated cart id on a refusal", async () => {
    addToCart.mockResolvedValue({ ok: false, reason: "out-of-stock" });
    await addToCartAction({ sku: SKU, quantity: 1 });
    expect(serverLog()).not.toContain(ownerGuestId());
  });
});

describe("addToCartAction failure", () => {
  function mongoError() {
    const error = new Error(
      `E11000 duplicate key error collection: ecommerce.carts dup key: { guestId: "${COOKIE_ID}" } at mongodb://app:s3cret@db.internal:27017`,
    );
    error.name = "MongoServerError";
    return Object.assign(error, { code: 11000, keyValue: { guestId: COOKIE_ID } });
  }

  it("answers with the general message when the service throws", async () => {
    jar.set("guestId", COOKIE_ID);
    addToCart.mockRejectedValue(mongoError());

    const result = await addToCartAction({ sku: SKU, quantity: 1 });

    expect(result).toStrictEqual({ ok: false, message: CART_ERROR_MESSAGE });
    expect(JSON.stringify(result)).not.toContain("E11000");
  });

  it("writes no cookie and refreshes nothing when the service throws", async () => {
    addToCart.mockRejectedValue(mongoError());
    await addToCartAction({ sku: SKU, quantity: 1 });
    expect(cookieSet).not.toHaveBeenCalled();
    expect(cacheCalls()).toEqual([]);
  });

  it("logs the failure without the error message, the cart id or the connection string", async () => {
    jar.set("guestId", COOKIE_ID);
    addToCart.mockRejectedValue(mongoError());
    await addToCartAction({ sku: SKU, quantity: 1 });

    const logged = serverLog();
    expect(logged).not.toBe("");
    expect(logged).not.toContain(COOKIE_ID);
    expect(logged).not.toContain("E11000");
    expect(logged).not.toContain("duplicate key");
    expect(logged).not.toContain("mongodb://");
    expect(logged).not.toContain("s3cret");
  });

  it("fails closed when the cookie store cannot be read", async () => {
    cookies.mockRejectedValue(new Error("cookies() called outside a request scope"));

    expect(await addToCartAction({ sku: SKU, quantity: 1 })).toStrictEqual({
      ok: false,
      message: CART_ERROR_MESSAGE,
    });
    expect(addToCart).not.toHaveBeenCalled();
    expect(cookieSet).not.toHaveBeenCalled();
  });
});

describe("addToCartFormAction", () => {
  function form(fields: Record<string, string>): FormData {
    const data = new FormData();
    for (const [name, value] of Object.entries(fields)) data.append(name, value);
    return data;
  }

  it("adds the form's variant with the quantity as a number", async () => {
    jar.set("guestId", COOKIE_ID);
    addToCart.mockResolvedValue({ ok: true, itemCount: 2 });

    expect(await addToCartFormAction(null, form({ sku: SKU, quantity: "2" }))).toStrictEqual({
      ok: true,
      itemCount: 2,
    });
    expect(addToCart).toHaveBeenCalledTimes(1);
    expect(addToCart).toHaveBeenCalledWith({ guestId: COOKIE_ID }, { sku: SKU, quantity: 2 });
  });

  it("adds a socks variant from the form", async () => {
    jar.set("guestId", COOKIE_ID);
    await addToCartFormAction(null, form({ sku: SOCKS_SKU, quantity: "1" }));
    expect(addToCart).toHaveBeenCalledWith({ guestId: COOKIE_ID }, { sku: SOCKS_SKU, quantity: 1 });
  });

  it("passes only sku and quantity on to the service, whatever else the form carries", async () => {
    jar.set("guestId", COOKIE_ID);
    await addToCartFormAction(
      null,
      form({
        sku: SKU,
        quantity: "3",
        price: "1",
        unitPrice: "1",
        productId: "65f000000000000000000001",
        guestId: ATTACKER_ID,
        userId: "65f000000000000000000002",
        stock: "999",
      }),
    );
    expect(addToCart).toHaveBeenCalledTimes(1);
    expect(addToCart).toHaveBeenCalledWith({ guestId: COOKIE_ID }, { sku: SKU, quantity: 3 });
  });

  it("does not adopt a guestId field from the form when the visitor has no cookie", async () => {
    await addToCartFormAction(null, form({ sku: SKU, quantity: "1", guestId: ATTACKER_ID }));
    expect(ownerGuestId()).not.toBe(ATTACKER_ID);
    expect(cookieSet).toHaveBeenCalledTimes(1);
    expect(cookieSet.mock.calls[0][1]).not.toBe(ATTACKER_ID);
  });

  it.each([
    ["no previous answer", null],
    ["a previous success", { ok: true as const, itemCount: 99 }],
    ["a previous refusal", { ok: false as const, message: "Ürün sepete eklendi." }],
    [
      "a forged previous state",
      { ok: true, itemCount: 5, sku: "OTHER-SKU", quantity: 9, guestId: ATTACKER_ID } as unknown as null,
    ],
  ])("ignores the previous state when it is %s", async (_label, previous) => {
    jar.set("guestId", COOKIE_ID);
    addToCart.mockResolvedValue({ ok: true, itemCount: 1 });

    expect(await addToCartFormAction(previous, form({ sku: SKU, quantity: "1" }))).toStrictEqual({
      ok: true,
      itemCount: 1,
    });
    expect(addToCart).toHaveBeenCalledWith({ guestId: COOKIE_ID }, { sku: SKU, quantity: 1 });
  });

  it("does not read form fields from the previous state", async () => {
    const previous = form({ sku: SKU, quantity: "1" }) as unknown as null;
    const result = await addToCartFormAction(previous, form({}));
    expect(result).toStrictEqual({ ok: false, message: addToCartMessage("invalid-input") });
    expect(addToCart).not.toHaveBeenCalled();
  });

  it.each([
    ["empty", ""],
    ["zero", "0"],
    ["negative", "-1"],
    ["a decimal", "1.5"],
    ["exponent notation", "1e1"],
    ["letters", "abc"],
    ["a very large number", "99999999999999999999"],
    ["above the per-line limit", "11"],
  ])(
    "refuses a quantity that is %s without calling the service or writing a cookie",
    async (_label, quantity) => {
      jar.set("guestId", COOKIE_ID);
      expect(await addToCartFormAction(null, form({ sku: SKU, quantity }))).toStrictEqual({
        ok: false,
        message: addToCartMessage("invalid-input"),
      });
      expect(addToCart).not.toHaveBeenCalled();
      expect(cookieSet).not.toHaveBeenCalled();
      expect(cacheCalls()).toEqual([]);
    },
  );

  it("refuses a form without a SKU", async () => {
    expect(await addToCartFormAction(null, form({ quantity: "1" }))).toStrictEqual({
      ok: false,
      message: addToCartMessage("invalid-input"),
    });
    expect(addToCart).not.toHaveBeenCalled();
  });

  it.each([
    ["undefined", undefined],
    ["null", null],
    ["a plain object with valid fields", { sku: SKU, quantity: 1 }],
    ["a string", "sku=TS-BASIC-SIYAH-M&quantity=1"],
  ])("refuses input that is not form data (%s) without throwing", async (_label, input) => {
    await expect(addToCartFormAction(null, input as unknown as FormData)).resolves.toStrictEqual({
      ok: false,
      message: addToCartMessage("invalid-input"),
    });
    expect(addToCart).not.toHaveBeenCalled();
    expect(cookieSet).not.toHaveBeenCalled();
  });

  it("shows a stock refusal as its Turkish message and writes no cookie", async () => {
    addToCart.mockResolvedValue({ ok: false, reason: "insufficient-stock", stock: 3 });
    expect(await addToCartFormAction(null, form({ sku: SKU, quantity: "4" }))).toStrictEqual({
      ok: false,
      message: addToCartMessage("insufficient-stock"),
    });
    expect(cookieSet).not.toHaveBeenCalled();
  });

  it("writes the cookie only on a successful add", async () => {
    await addToCartFormAction(null, form({ sku: SKU, quantity: "1" }));
    const guestId = ownerGuestId();
    expect(cookieSet).toHaveBeenCalledTimes(1);
    expect(cookieSet.mock.calls[0][0]).toBe("guestId");
    expect(cookieSet.mock.calls[0][1]).toBe(guestId);
  });

  it("returns only the item count on success", async () => {
    addToCart.mockResolvedValue({ ok: true, itemCount: 4, lines: [{ sku: SKU, quantity: 4 }], stock: 12 });
    expect(await addToCartFormAction(null, form({ sku: SKU, quantity: "4" }))).toStrictEqual({
      ok: true,
      itemCount: 4,
    });
  });

  it("answers with the general message and writes nothing when the service throws", async () => {
    jar.set("guestId", COOKIE_ID);
    addToCart.mockRejectedValue(new Error(`E11000 dup key: { guestId: "${COOKIE_ID}" }`));

    const result = await addToCartFormAction(null, form({ sku: SKU, quantity: "1" }));

    expect(result).toStrictEqual({ ok: false, message: CART_ERROR_MESSAGE });
    expect(cookieSet).not.toHaveBeenCalled();
    expect(cacheCalls()).toEqual([]);
  });
});

const UPDATE_REASONS = [
  "invalid-input",
  "not-in-cart",
  "not-found",
  "out-of-stock",
  "insufficient-stock",
  "line-limit-reached",
] as const;

const REMOVE_REASONS = ["invalid-input", "not-in-cart"] as const;

function lineForm(fields: Record<string, string>): FormData {
  const data = new FormData();
  for (const [name, value] of Object.entries(fields)) data.append(name, value);
  return data;
}

/** Parses every JSON line written to the server console. */
function jsonLogEntries(): unknown[] {
  return consoleSpies
    .flatMap((spy) => spy.mock.calls as unknown[][])
    .map((args) => {
      expect(args).toHaveLength(1);
      expect(typeof args[0]).toBe("string");
      return JSON.parse(args[0] as string) as unknown;
    });
}

function mongoErrorQuotingTheCart() {
  const error = new Error(
    `Plan executor error :: caused by :: guestId "${COOKIE_ID}" mongodb://app:s3cret@db.internal:27017`,
  );
  error.name = "MongoServerError";
  return Object.assign(error, { code: 2, keyValue: { guestId: COOKIE_ID } });
}

/** The guest cookie was written exactly once, renewing `id` for the cart lifetime. */
function expectCookieRenewed(id: string, { production = false } = {}) {
  expect(cookieSet).toHaveBeenCalledTimes(1);
  expect(cookieSet).toHaveBeenCalledWith(production ? "__Host-guestId" : "guestId", id, {
    httpOnly: true,
    secure: production,
    sameSite: "lax",
    path: "/",
    maxAge: GUEST_CART_TTL_SECONDS,
  });
}

describe("setCartLineQuantityAction input", () => {
  it.each([
    ["a zero quantity", { sku: SKU, quantity: 0 }],
    ["a negative quantity", { sku: SKU, quantity: -1 }],
    ["a fractional quantity", { sku: SKU, quantity: 1.5 }],
    ["a quantity above the per-line limit", { sku: SKU, quantity: 11 }],
    ["a quantity sent as text", { sku: SKU, quantity: "2" }],
    ["a missing quantity", { sku: SKU }],
    ["an operator object as SKU", { sku: { $ne: null }, quantity: 1 }],
    ["a missing SKU", { quantity: 1 }],
    ["null", null],
    ["no input at all", undefined],
  ])("refuses %s without calling the service, writing a cookie or refreshing", async (_label, input) => {
    jar.set("guestId", COOKIE_ID);
    expect(await setCartLineQuantityAction(input)).toStrictEqual({
      ok: false,
      message: setCartLineQuantityMessage("invalid-input"),
    });
    expect(setCartLineQuantity).not.toHaveBeenCalled();
    expect(cookieSet).not.toHaveBeenCalled();
    expect(cacheCalls()).toEqual([]);
  });

  it("passes only sku and quantity on, with the cart id from the cookie", async () => {
    jar.set("guestId", COOKIE_ID);
    await setCartLineQuantityAction({
      sku: SKU,
      quantity: 2,
      guestId: ATTACKER_ID,
      userId: "65f000000000000000000002",
      price: 1,
      unitPrice: 1,
      productId: "65f000000000000000000001",
      stock: 999,
    });
    expect(setCartLineQuantity).toHaveBeenCalledTimes(1);
    expect(setCartLineQuantity).toHaveBeenCalledWith({ guestId: COOKIE_ID }, { sku: SKU, quantity: 2 });
    expectCookieRenewed(COOKIE_ID);
    expect(JSON.stringify(cookieSet.mock.calls)).not.toContain(ATTACKER_ID);
  });

  it("forwards a socks SKU unchanged", async () => {
    jar.set("guestId", COOKIE_ID);
    await setCartLineQuantityAction({ sku: SOCKS_SKU, quantity: 3 });
    expect(setCartLineQuantity).toHaveBeenCalledWith(
      { guestId: COOKIE_ID },
      { sku: SOCKS_SKU, quantity: 3 },
    );
  });
});

describe("setCartLineQuantityAction guest cookie", () => {
  it("refuses a visitor without a cookie as not in cart, even with a guestId in the input", async () => {
    expect(
      await setCartLineQuantityAction({ sku: SKU, quantity: 1, guestId: ATTACKER_ID }),
    ).toStrictEqual({ ok: false, message: setCartLineQuantityMessage("not-in-cart") });
    expect(setCartLineQuantity).not.toHaveBeenCalled();
    expect(cookieSet).not.toHaveBeenCalled();
    expect(cacheCalls()).toEqual([]);
  });

  it.each([
    ["empty", ""],
    ["too short", "abc"],
    ["with a forbidden character", "aaaaaaaaaaaaaaaa$ne"],
    ["an operator object", { $ne: null }],
  ])("refuses a cookie value that is %s as not in cart and issues no new id", async (_label, raw) => {
    jar.set("guestId", raw);
    expect(await setCartLineQuantityAction({ sku: SKU, quantity: 1 })).toStrictEqual({
      ok: false,
      message: setCartLineQuantityMessage("not-in-cart"),
    });
    expect(setCartLineQuantity).not.toHaveBeenCalled();
    expect(cookieSet).not.toHaveBeenCalled();
  });

  it("renews the existing cookie with the same id on success, never a new one", async () => {
    jar.set("guestId", COOKIE_ID);
    await setCartLineQuantityAction({ sku: SKU, quantity: 1 });
    expect(setCartLineQuantity).toHaveBeenCalledTimes(1);
    expectCookieRenewed(COOKIE_ID);
  });

  it("renews the cookie with the id it read, not one the service result carries", async () => {
    jar.set("guestId", COOKIE_ID);
    setCartLineQuantity.mockResolvedValue({ ok: true, itemCount: 1, guestId: ATTACKER_ID });
    await setCartLineQuantityAction({ sku: SKU, quantity: 1 });
    expectCookieRenewed(COOKIE_ID);
  });

  it("renews the cookie only after the service answered", async () => {
    jar.set("guestId", COOKIE_ID);
    await setCartLineQuantityAction({ sku: SKU, quantity: 1 });
    expect(setCartLineQuantity.mock.invocationCallOrder[0]).toBeLessThan(
      cookieSet.mock.invocationCallOrder[0],
    );
  });

  it("reads and renews the __Host- cookie in production and ignores an unprefixed one", async () => {
    vi.stubEnv("NODE_ENV", "production");
    jar.set("guestId", ATTACKER_ID);
    jar.set("__Host-guestId", COOKIE_ID);
    await setCartLineQuantityAction({ sku: SKU, quantity: 1 });
    expect(setCartLineQuantity).toHaveBeenCalledWith({ guestId: COOKIE_ID }, { sku: SKU, quantity: 1 });
    expectCookieRenewed(COOKIE_ID, { production: true });
  });

  it("refuses an unprefixed cookie in production as not in cart and writes no cookie", async () => {
    vi.stubEnv("NODE_ENV", "production");
    jar.set("guestId", COOKIE_ID);
    expect(await setCartLineQuantityAction({ sku: SKU, quantity: 1 })).toStrictEqual({
      ok: false,
      message: setCartLineQuantityMessage("not-in-cart"),
    });
    expect(setCartLineQuantity).not.toHaveBeenCalled();
    expect(cookieSet).not.toHaveBeenCalled();
  });
});

describe("setCartLineQuantityAction result", () => {
  it("returns only the item count on success and refreshes the page", async () => {
    jar.set("guestId", COOKIE_ID);
    setCartLineQuantity.mockResolvedValue({ ok: true, itemCount: 6, stock: 12, guestId: COOKIE_ID });

    expect(await setCartLineQuantityAction({ sku: SKU, quantity: 4 })).toStrictEqual({
      ok: true,
      itemCount: 6,
    });
    expect(refresh).toHaveBeenCalledTimes(1);
    expect(updateTag).not.toHaveBeenCalled();
    expect(revalidateTag).not.toHaveBeenCalled();
    expect(revalidatePath).not.toHaveBeenCalled();
  });

  it.each(UPDATE_REASONS)(
    "turns the refusal %s into its message, does not refresh and writes no cookie",
    async (reason) => {
      jar.set("guestId", COOKIE_ID);
      setCartLineQuantity.mockResolvedValue({ ok: false, reason, stock: 3 });

      const result = await setCartLineQuantityAction({ sku: SKU, quantity: 4 });

      expect(result).toStrictEqual({ ok: false, message: setCartLineQuantityMessage(reason) });
      expect(cacheCalls()).toEqual([]);
      expect(cookieSet).not.toHaveBeenCalled();
    },
  );

  it.each(UPDATE_REASONS)("logs the refusal %s as JSON without the cart id", async (reason) => {
    jar.set("guestId", COOKIE_ID);
    setCartLineQuantity.mockResolvedValue({ ok: false, reason });
    await setCartLineQuantityAction({ sku: SKU, quantity: 4 });

    const entries = jsonLogEntries();
    expect(entries).toHaveLength(1);
    expect(entries[0]).toMatchObject({ event: "cart.update.rejected", reason });
    expect(serverLog()).not.toContain(COOKIE_ID);
  });

  it("does not log the text sent as SKU when no such variant exists", async () => {
    jar.set("guestId", COOKIE_ID);
    setCartLineQuantity.mockResolvedValue({ ok: false, reason: "not-found" });
    await setCartLineQuantityAction({ sku: "someone@example.com", quantity: 1 });
    expect(serverLog()).toContain("not-found");
    expect(serverLog()).not.toContain("someone@example.com");
  });

  it("does not log the text sent as SKU when it is not a line of the visitor's cart", async () => {
    // The service now answers not-in-cart before the catalog is consulted, so the SKU is unverified client text.
    jar.set("guestId", COOKIE_ID);
    setCartLineQuantity.mockResolvedValue({ ok: false, reason: "not-in-cart" });
    await setCartLineQuantityAction({ sku: "someone@example.com", quantity: 1 });
    expect(serverLog()).toContain("not-in-cart");
    expect(serverLog()).not.toContain("someone@example.com");
  });

  it("logs a missing cookie as a not-in-cart refusal", async () => {
    await setCartLineQuantityAction({ sku: SKU, quantity: 1 });
    expect(jsonLogEntries()).toStrictEqual([{ event: "cart.update.rejected", reason: "not-in-cart" }]);
  });

  it("logs an invalid input without echoing what was sent", async () => {
    jar.set("guestId", COOKIE_ID);
    await setCartLineQuantityAction({ sku: "A".repeat(65), quantity: 1, email: "ayse@example.com" });
    expect(jsonLogEntries()).toStrictEqual([{ event: "cart.update.rejected", reason: "invalid-input" }]);
    expect(serverLog()).not.toContain("ayse@example.com");
    expect(serverLog()).not.toContain(COOKIE_ID);
  });
});

describe("setCartLineQuantityAction failure", () => {
  it("answers with the general update message, refreshes nothing and logs no detail when the service throws", async () => {
    jar.set("guestId", COOKIE_ID);
    setCartLineQuantity.mockRejectedValue(mongoErrorQuotingTheCart());

    const result = await setCartLineQuantityAction({ sku: SKU, quantity: 1 });

    expect(result).toStrictEqual({ ok: false, message: CART_UPDATE_ERROR_MESSAGE });
    expect(cacheCalls()).toEqual([]);
    expect(cookieSet).not.toHaveBeenCalled();
    expect(jsonLogEntries()).toStrictEqual([
      { event: "cart.update.failed", errorName: "MongoServerError", errorCode: 2 },
    ]);
    const logged = serverLog();
    expect(logged).not.toContain(COOKIE_ID);
    expect(logged).not.toContain("Plan executor");
    expect(logged).not.toContain("mongodb://");
  });

  it("fails closed when the cookie store cannot be read", async () => {
    cookies.mockRejectedValue(new Error("cookies() called outside a request scope"));

    expect(await setCartLineQuantityAction({ sku: SKU, quantity: 1 })).toStrictEqual({
      ok: false,
      message: CART_UPDATE_ERROR_MESSAGE,
    });
    expect(setCartLineQuantity).not.toHaveBeenCalled();
    expect(cacheCalls()).toEqual([]);
    expect(cookieSet).not.toHaveBeenCalled();
  });
});

describe("setCartLineQuantityFormAction", () => {
  it("sets the form's line to the quantity as a number", async () => {
    jar.set("guestId", COOKIE_ID);
    setCartLineQuantity.mockResolvedValue({ ok: true, itemCount: 3 });

    expect(
      await setCartLineQuantityFormAction(null, lineForm({ sku: SKU, quantity: "3" })),
    ).toStrictEqual({ ok: true, itemCount: 3 });
    expect(setCartLineQuantity).toHaveBeenCalledWith({ guestId: COOKIE_ID }, { sku: SKU, quantity: 3 });
  });

  it("reads only sku and quantity from the form", async () => {
    jar.set("guestId", COOKIE_ID);
    await setCartLineQuantityFormAction(
      null,
      lineForm({
        sku: SKU,
        quantity: "2",
        guestId: ATTACKER_ID,
        price: "1",
        productId: "65f000000000000000000001",
      }),
    );
    expect(setCartLineQuantity).toHaveBeenCalledTimes(1);
    expect(setCartLineQuantity).toHaveBeenCalledWith({ guestId: COOKIE_ID }, { sku: SKU, quantity: 2 });
  });

  it.each(["", "0", "-1", "1.5", "11", "abc"])(
    "refuses the form quantity %j without calling the service",
    async (quantity) => {
      jar.set("guestId", COOKIE_ID);
      expect(
        await setCartLineQuantityFormAction(null, lineForm({ sku: SKU, quantity })),
      ).toStrictEqual({ ok: false, message: setCartLineQuantityMessage("invalid-input") });
      expect(setCartLineQuantity).not.toHaveBeenCalled();
      expect(cacheCalls()).toEqual([]);
    },
  );

  it("ignores the previous state", async () => {
    jar.set("guestId", COOKIE_ID);
    const forged = { ok: true, itemCount: 9, sku: "OTHER", guestId: ATTACKER_ID } as unknown as null;
    await setCartLineQuantityFormAction(forged, lineForm({ sku: SKU, quantity: "1" }));
    expect(setCartLineQuantity).toHaveBeenCalledWith({ guestId: COOKIE_ID }, { sku: SKU, quantity: 1 });
  });

  it("refuses input that is not form data without throwing", async () => {
    jar.set("guestId", COOKIE_ID);
    await expect(
      setCartLineQuantityFormAction(null, { sku: SKU, quantity: 1 } as unknown as FormData),
    ).resolves.toStrictEqual({ ok: false, message: setCartLineQuantityMessage("invalid-input") });
    expect(setCartLineQuantity).not.toHaveBeenCalled();
  });
});

describe("removeCartLineAction", () => {
  it("removes the line from the cookie's cart, returns only the item count and refreshes", async () => {
    jar.set("guestId", COOKIE_ID);
    removeCartLine.mockResolvedValue({ ok: true, itemCount: 2, guestId: COOKIE_ID });

    expect(await removeCartLineAction({ sku: SKU })).toStrictEqual({ ok: true, itemCount: 2 });
    expect(removeCartLine).toHaveBeenCalledTimes(1);
    expect(removeCartLine).toHaveBeenCalledWith({ guestId: COOKIE_ID }, { sku: SKU });
    expect(refresh).toHaveBeenCalledTimes(1);
    expect(updateTag).not.toHaveBeenCalled();
    expect(revalidateTag).not.toHaveBeenCalled();
    expect(revalidatePath).not.toHaveBeenCalled();
    // Renews the cookie it read; the id the service result carries is ignored.
    expectCookieRenewed(COOKIE_ID);
  });

  it("renews the cookie only after the service answered", async () => {
    jar.set("guestId", COOKIE_ID);
    await removeCartLineAction({ sku: SKU });
    expect(removeCartLine.mock.invocationCallOrder[0]).toBeLessThan(
      cookieSet.mock.invocationCallOrder[0],
    );
  });

  it("passes only the SKU on, never a guestId, quantity or product id from the input", async () => {
    jar.set("guestId", COOKIE_ID);
    await removeCartLineAction({
      sku: SOCKS_SKU,
      guestId: ATTACKER_ID,
      quantity: 3,
      productId: "65f000000000000000000001",
    });
    expect(removeCartLine).toHaveBeenCalledWith({ guestId: COOKIE_ID }, { sku: SOCKS_SKU });
    expectCookieRenewed(COOKIE_ID);
    expect(JSON.stringify(cookieSet.mock.calls)).not.toContain(ATTACKER_ID);
  });

  it("reads and renews the __Host- cookie in production and ignores an unprefixed one", async () => {
    vi.stubEnv("NODE_ENV", "production");
    jar.set("guestId", ATTACKER_ID);
    jar.set("__Host-guestId", COOKIE_ID);
    await removeCartLineAction({ sku: SKU });
    expect(removeCartLine).toHaveBeenCalledWith({ guestId: COOKIE_ID }, { sku: SKU });
    expectCookieRenewed(COOKIE_ID, { production: true });
  });

  it.each([
    ["an operator object as SKU", { sku: { $ne: null } }],
    ["an empty SKU", { sku: "  " }],
    ["a missing SKU", {}],
    ["null", null],
    ["no input at all", undefined],
  ])("refuses %s without calling the service or refreshing", async (_label, input) => {
    jar.set("guestId", COOKIE_ID);
    expect(await removeCartLineAction(input)).toStrictEqual({
      ok: false,
      message: removeCartLineMessage("invalid-input"),
    });
    expect(removeCartLine).not.toHaveBeenCalled();
    expect(cacheCalls()).toEqual([]);
    expect(cookieSet).not.toHaveBeenCalled();
    expect(jsonLogEntries()).toStrictEqual([{ event: "cart.remove.rejected", reason: "invalid-input" }]);
  });

  it("refuses a visitor without a cookie as not in cart, even with a guestId in the input", async () => {
    expect(await removeCartLineAction({ sku: SKU, guestId: ATTACKER_ID })).toStrictEqual({
      ok: false,
      message: removeCartLineMessage("not-in-cart"),
    });
    expect(removeCartLine).not.toHaveBeenCalled();
    expect(cookieSet).not.toHaveBeenCalled();
    expect(cacheCalls()).toEqual([]);
  });

  it("refuses a malformed cookie value as not in cart and issues no new id", async () => {
    jar.set("guestId", { $ne: null });
    expect(await removeCartLineAction({ sku: SKU })).toStrictEqual({
      ok: false,
      message: removeCartLineMessage("not-in-cart"),
    });
    expect(removeCartLine).not.toHaveBeenCalled();
    expect(cookieSet).not.toHaveBeenCalled();
  });

  it.each(REMOVE_REASONS)(
    "turns the refusal %s into its message, does not refresh and logs it without the cart id",
    async (reason) => {
      jar.set("guestId", COOKIE_ID);
      removeCartLine.mockResolvedValue({ ok: false, reason });

      expect(await removeCartLineAction({ sku: SKU })).toStrictEqual({
        ok: false,
        message: removeCartLineMessage(reason),
      });
      expect(cacheCalls()).toEqual([]);
      expect(cookieSet).not.toHaveBeenCalled();
      expect(jsonLogEntries()).toStrictEqual([{ event: "cart.remove.rejected", reason }]);
      expect(serverLog()).not.toContain(COOKIE_ID);
    },
  );

  it("answers with the general removal message, refreshes nothing and logs no detail when the service throws", async () => {
    jar.set("guestId", COOKIE_ID);
    removeCartLine.mockRejectedValue(mongoErrorQuotingTheCart());

    expect(await removeCartLineAction({ sku: SKU })).toStrictEqual({
      ok: false,
      message: CART_REMOVE_ERROR_MESSAGE,
    });
    expect(cacheCalls()).toEqual([]);
    expect(cookieSet).not.toHaveBeenCalled();
    expect(jsonLogEntries()).toStrictEqual([
      { event: "cart.remove.failed", errorName: "MongoServerError", errorCode: 2 },
    ]);
    const logged = serverLog();
    expect(logged).not.toContain(COOKIE_ID);
    expect(logged).not.toContain("Plan executor");
    expect(logged).not.toContain("mongodb://");
  });

  it("fails closed when the cookie store cannot be read", async () => {
    cookies.mockRejectedValue(new Error("cookies() called outside a request scope"));

    expect(await removeCartLineAction({ sku: SKU })).toStrictEqual({
      ok: false,
      message: CART_REMOVE_ERROR_MESSAGE,
    });
    expect(removeCartLine).not.toHaveBeenCalled();
    expect(cookieSet).not.toHaveBeenCalled();
  });
});

describe("removeCartLineFormAction", () => {
  it("reads only the sku field from the form", async () => {
    jar.set("guestId", COOKIE_ID);
    await removeCartLineFormAction(
      null,
      lineForm({ sku: SKU, quantity: "5", guestId: ATTACKER_ID, productId: "65f000000000000000000001" }),
    );
    expect(removeCartLine).toHaveBeenCalledTimes(1);
    expect(removeCartLine).toHaveBeenCalledWith({ guestId: COOKIE_ID }, { sku: SKU });
  });

  it("ignores the previous state", async () => {
    jar.set("guestId", COOKIE_ID);
    const forged = { ok: true, itemCount: 9, sku: "OTHER" } as unknown as null;
    await removeCartLineFormAction(forged, lineForm({ sku: SKU }));
    expect(removeCartLine).toHaveBeenCalledWith({ guestId: COOKIE_ID }, { sku: SKU });
  });

  it("refuses a form without a SKU", async () => {
    jar.set("guestId", COOKIE_ID);
    expect(await removeCartLineFormAction(null, lineForm({}))).toStrictEqual({
      ok: false,
      message: removeCartLineMessage("invalid-input"),
    });
    expect(removeCartLine).not.toHaveBeenCalled();
  });

  it("refuses input that is not form data without throwing", async () => {
    await expect(
      removeCartLineFormAction(null, { sku: SKU } as unknown as FormData),
    ).resolves.toStrictEqual({ ok: false, message: removeCartLineMessage("invalid-input") });
    expect(removeCartLine).not.toHaveBeenCalled();
  });
});
