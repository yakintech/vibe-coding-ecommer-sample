import { describe, expect, it } from "vitest";
import { MAX_CART_LINES, MAX_QUANTITY_PER_LINE } from "@/lib/cart";
import {
  addToCartMessage,
  CART_ERROR_MESSAGE,
  CART_RATE_LIMITED_MESSAGE,
  failedAddLogEntry,
  failedRateLimitLogEntry,
  rateLimitedAddLogEntry,
  failedCountLogEntry,
  failedViewLogEntry,
  rejectedAddLogEntry,
  type AddToCartFailure,
} from "./cart-feedback";

const REASONS: AddToCartFailure[] = [
  "invalid-input",
  "not-found",
  "out-of-stock",
  "insufficient-stock",
  "line-limit-reached",
  "cart-full",
];

const GUEST_ID = "3f0c2a4e-9b1d-4c7a-8e2f-5a6b7c8d9e0f";
const SKU = "TS-BASIC-SIYAH-M";

function numbersIn(text: string): number[] {
  return (text.match(/\d+/g) ?? []).map(Number);
}

describe("addToCartMessage", () => {
  it.each(REASONS)("gives %s a customer-facing sentence, not the reason code", (reason) => {
    const message = addToCartMessage(reason);
    expect(message.trim().length).toBeGreaterThan(10);
    expect(message).not.toContain(reason);
    expect(message).toMatch(/[.!]$/);
  });

  it("gives every reason its own message", () => {
    const messages = REASONS.map((reason) => addToCartMessage(reason));
    expect(new Set(messages).size).toBe(REASONS.length);
  });

  it.each(["invalid-input", "not-found", "out-of-stock", "insufficient-stock"] as const)(
    "puts no number at all in the %s message",
    (reason) => {
      expect(numbersIn(addToCartMessage(reason))).toEqual([]);
    },
  );

  it("names no number other than the per-line limit when the line limit is reached", () => {
    for (const n of numbersIn(addToCartMessage("line-limit-reached"))) {
      expect(n).toBe(MAX_QUANTITY_PER_LINE);
    }
  });

  it("names no number other than the line count limit when the cart is full", () => {
    for (const n of numbersIn(addToCartMessage("cart-full"))) {
      expect(n).toBe(MAX_CART_LINES);
    }
  });

  it.each(["something-new", "", "__proto__", "constructor", "toString", "hasOwnProperty"])(
    "falls back to the general message for the unknown reason %j",
    (reason) => {
      expect(addToCartMessage(reason as unknown as AddToCartFailure)).toBe(CART_ERROR_MESSAGE);
    },
  );
});

describe("CART_ERROR_MESSAGE", () => {
  it("is a sentence that carries no number and no technical detail", () => {
    expect(CART_ERROR_MESSAGE.trim().length).toBeGreaterThan(10);
    expect(numbersIn(CART_ERROR_MESSAGE)).toEqual([]);
    expect(CART_ERROR_MESSAGE).not.toMatch(/mongo|error|exception|stack|E11000/i);
  });
});

describe("rejectedAddLogEntry", () => {
  it.each(REASONS)("records the reason %s and the validated SKU", (reason) => {
    expect(rejectedAddLogEntry(reason, SKU)).toStrictEqual({
      event: "cart.add.rejected",
      reason,
      sku: SKU,
    });
  });

  it("has no sku key when the SKU never passed validation", () => {
    expect(rejectedAddLogEntry("invalid-input")).toStrictEqual({
      event: "cart.add.rejected",
      reason: "invalid-input",
    });
  });

  it("is plain and serializable", () => {
    const entry = rejectedAddLogEntry("out-of-stock", SKU);
    expect(structuredClone(entry)).toStrictEqual(entry);
    expect(JSON.parse(JSON.stringify(entry))).toStrictEqual(entry);
  });
});

describe("failedAddLogEntry", () => {
  function mongoDuplicateKeyError() {
    const error = new Error(
      `E11000 duplicate key error collection: ecommerce.carts index: guestId_1 dup key: { guestId: "${GUEST_ID}" }`,
    );
    error.name = "MongoServerError";
    return Object.assign(error, {
      code: 11000,
      keyValue: { guestId: GUEST_ID },
      keyPattern: { guestId: 1 },
      errmsg: `dup key: { guestId: "${GUEST_ID}" }`,
    });
  }

  it("keeps only the name and the code of a Mongo error", () => {
    expect(failedAddLogEntry(mongoDuplicateKeyError())).toStrictEqual({
      event: "cart.add.failed",
      errorName: "MongoServerError",
      errorCode: 11000,
    });
  });

  it("leaves the cart id, the message and the stack out of the serialized entry", () => {
    const error = mongoDuplicateKeyError();
    const logged = JSON.stringify(failedAddLogEntry(error));
    expect(logged).not.toContain(GUEST_ID);
    expect(logged).not.toContain("E11000");
    expect(logged).not.toContain("duplicate key");
    expect(logged).not.toContain("cart-feedback.test");
  });

  it("leaves a connection string in the message out", () => {
    const error = new Error(
      "connect ECONNREFUSED mongodb://app:s3cret@db.internal:27017/ecommerce",
    );
    error.name = "MongooseServerSelectionError";
    const logged = JSON.stringify(failedAddLogEntry(error));
    expect(logged).not.toContain("mongodb://");
    expect(logged).not.toContain("s3cret");
    expect(failedAddLogEntry(error)).toStrictEqual({
      event: "cart.add.failed",
      errorName: "MongooseServerSelectionError",
    });
  });

  it("keeps a string code", () => {
    const error = Object.assign(new Error("boom"), { code: "ECONNREFUSED" });
    expect(failedAddLogEntry(error)).toStrictEqual({
      event: "cart.add.failed",
      errorName: "Error",
      errorCode: "ECONNREFUSED",
    });
  });

  it("drops a code that is not a string or a number", () => {
    const error = Object.assign(new Error("boom"), { code: { guestId: GUEST_ID } });
    const entry = failedAddLogEntry(error);
    expect(entry).toStrictEqual({ event: "cart.add.failed", errorName: "Error" });
    expect(JSON.stringify(entry)).not.toContain(GUEST_ID);
  });

  it.each([
    ["a string", `cart ${GUEST_ID} is broken`],
    ["a plain object with a message", { message: `cart ${GUEST_ID} is broken` }],
    ["null", null],
    ["undefined", undefined],
  ])("records a thrown value that is %s as an unknown error", (_label, thrown) => {
    const entry = failedAddLogEntry(thrown);
    expect(entry).toStrictEqual({ event: "cart.add.failed", errorName: "UnknownError" });
    expect(JSON.stringify(entry)).not.toContain(GUEST_ID);
  });

  it("is plain and serializable", () => {
    const entry = failedAddLogEntry(mongoDuplicateKeyError());
    expect(structuredClone(entry)).toStrictEqual(entry);
  });
});

describe("failedCountLogEntry", () => {
  function mongoErrorQuotingTheCart() {
    const error = new Error(
      `Executor error during find command :: caused by :: guestId "${GUEST_ID}" mongodb://app:s3cret@db.internal:27017/ecommerce`,
    );
    error.name = "MongoServerError";
    return Object.assign(error, { code: 96, keyValue: { guestId: GUEST_ID } });
  }

  it("records a failed count read under its own event with only the name and code", () => {
    expect(failedCountLogEntry(mongoErrorQuotingTheCart())).toStrictEqual({
      event: "cart.count.failed",
      errorName: "MongoServerError",
      errorCode: 96,
    });
  });

  it("leaves the message, the stack, the cart id and the connection string out", () => {
    const error = mongoErrorQuotingTheCart();
    const logged = JSON.stringify(failedCountLogEntry(error));
    expect(logged).not.toContain(GUEST_ID);
    expect(logged).not.toContain("Executor error");
    expect(logged).not.toContain("mongodb://");
    expect(logged).not.toContain("s3cret");
    expect(logged).not.toContain("cart-feedback.test");
    expect(logged).not.toContain("stack");
    expect(logged).not.toContain("message");
  });

  it("drops a code that is not a string or a number", () => {
    const error = Object.assign(new Error("boom"), { code: { guestId: GUEST_ID } });
    expect(failedCountLogEntry(error)).toStrictEqual({
      event: "cart.count.failed",
      errorName: "Error",
    });
  });

  it.each([
    ["a string", `cart ${GUEST_ID} is broken`],
    ["a plain object with a message", { message: `cart ${GUEST_ID} is broken` }],
    ["null", null],
    ["undefined", undefined],
  ])("records a thrown value that is %s as an unknown error", (_label, thrown) => {
    const entry = failedCountLogEntry(thrown);
    expect(entry).toStrictEqual({ event: "cart.count.failed", errorName: "UnknownError" });
    expect(JSON.stringify(entry)).not.toContain(GUEST_ID);
  });

  it("does not change the event of a failed add", () => {
    const error = mongoErrorQuotingTheCart();
    expect(failedAddLogEntry(error).event).toBe("cart.add.failed");
    expect(failedCountLogEntry(error).event).toBe("cart.count.failed");
  });

  it("is plain and serializable", () => {
    const entry = failedCountLogEntry(mongoErrorQuotingTheCart());
    expect(structuredClone(entry)).toStrictEqual(entry);
  });
});

describe("failedViewLogEntry", () => {
  function mongoErrorQuotingTheCart() {
    const error = new Error(
      `Executor error during find command :: caused by :: guestId "${GUEST_ID}" mongodb://app:s3cret@db.internal:27017/ecommerce`,
    );
    error.name = "MongoServerError";
    return Object.assign(error, { code: 96, keyValue: { guestId: GUEST_ID } });
  }

  it("records a failed cart page read under its own event with only the name and code", () => {
    expect(failedViewLogEntry(mongoErrorQuotingTheCart())).toStrictEqual({
      event: "cart.view.failed",
      errorName: "MongoServerError",
      errorCode: 96,
    });
  });

  it("leaves the message, the stack, the cart id and the connection string out", () => {
    const logged = JSON.stringify(failedViewLogEntry(mongoErrorQuotingTheCart()));
    expect(logged).not.toContain(GUEST_ID);
    expect(logged).not.toContain("Executor error");
    expect(logged).not.toContain("mongodb://");
    expect(logged).not.toContain("s3cret");
    expect(logged).not.toContain("cart-feedback.test");
    expect(logged).not.toContain("stack");
    expect(logged).not.toContain("message");
  });

  it("drops a code that is not a string or a number", () => {
    const error = Object.assign(new Error("boom"), { code: { guestId: GUEST_ID } });
    const entry = failedViewLogEntry(error);
    expect(entry).toStrictEqual({ event: "cart.view.failed", errorName: "Error" });
    expect(JSON.stringify(entry)).not.toContain(GUEST_ID);
  });

  it.each([
    ["a string", `cart ${GUEST_ID} is broken`],
    ["a plain object with a message", { message: `cart ${GUEST_ID} is broken` }],
    ["null", null],
    ["undefined", undefined],
  ])("records a thrown value that is %s as an unknown error", (_label, thrown) => {
    const entry = failedViewLogEntry(thrown);
    expect(entry).toStrictEqual({ event: "cart.view.failed", errorName: "UnknownError" });
    expect(JSON.stringify(entry)).not.toContain(GUEST_ID);
  });

  it("keeps its event apart from failed adds and counts", () => {
    const error = mongoErrorQuotingTheCart();
    expect(failedViewLogEntry(error).event).toBe("cart.view.failed");
    expect(failedCountLogEntry(error).event).toBe("cart.count.failed");
    expect(failedAddLogEntry(error).event).toBe("cart.add.failed");
  });

  it("is plain and serializable", () => {
    const entry = failedViewLogEntry(mongoErrorQuotingTheCart());
    expect(structuredClone(entry)).toStrictEqual(entry);
  });
});

describe("CART_RATE_LIMITED_MESSAGE", () => {
  it("is the agreed Turkish sentence", () => {
    expect(CART_RATE_LIMITED_MESSAGE).toBe(
      "Çok fazla istek gönderildi. Lütfen biraz sonra tekrar deneyin.",
    );
  });

  it("differs from the general error and every refusal message", () => {
    expect(CART_RATE_LIMITED_MESSAGE).not.toBe(CART_ERROR_MESSAGE);
    for (const reason of REASONS) {
      expect(CART_RATE_LIMITED_MESSAGE).not.toBe(addToCartMessage(reason));
    }
  });
});

describe("rateLimitedAddLogEntry", () => {
  const IP = "203.0.113.7";

  it.each([
    ["ip", { kind: "ip", ip: IP } as const],
    ["unknown", { kind: "unknown" } as const],
    ["local", { kind: "local" } as const],
  ])("records only the %s bucket kind", (kind, client) => {
    expect(rateLimitedAddLogEntry(client)).toStrictEqual({
      event: "cart.add.rate_limited",
      client: kind,
    });
  });

  it("leaves the IP out of the serialized entry", () => {
    const logged = JSON.stringify(rateLimitedAddLogEntry({ kind: "ip", ip: IP }));
    expect(logged).not.toContain(IP);
    expect(logged).not.toMatch(/[0-9a-f]{64}/);
  });

  it("drops anything else the client object carries", () => {
    const client = { kind: "ip", ip: IP, guestId: GUEST_ID, sku: SKU } as unknown as {
      kind: "ip";
      ip: string;
    };
    const entry = rateLimitedAddLogEntry(client);
    expect(entry).toStrictEqual({ event: "cart.add.rate_limited", client: "ip" });
    expect(structuredClone(entry)).toStrictEqual(entry);
  });
});

describe("failedRateLimitLogEntry", () => {
  function mongoErrorQuotingTheKey() {
    const error = new Error(
      `E11000 duplicate key error collection: ecommerce.rateLimits dup key: { key: "cart-add:ip:203.0.113.7" } mongodb://app:s3cret@db.internal:27017`,
    );
    error.name = "MongoServerError";
    return Object.assign(error, { code: 11000, keyValue: { key: "cart-add:ip:203.0.113.7" } });
  }

  it("records a failed limit check under its own event with only the name and code", () => {
    expect(failedRateLimitLogEntry(mongoErrorQuotingTheKey())).toStrictEqual({
      event: "cart.add.rate_limit_failed",
      errorName: "MongoServerError",
      errorCode: 11000,
    });
  });

  it("leaves the message, the key, the IP and the connection string out", () => {
    const logged = JSON.stringify(failedRateLimitLogEntry(mongoErrorQuotingTheKey()));
    expect(logged).not.toContain("E11000");
    expect(logged).not.toContain("203.0.113.7");
    expect(logged).not.toContain("cart-add:");
    expect(logged).not.toContain("mongodb://");
    expect(logged).not.toContain("s3cret");
    expect(logged).not.toContain("message");
    expect(logged).not.toContain("stack");
  });

  it.each([
    ["a string", "rate limit for 203.0.113.7 failed"],
    ["null", null],
    ["undefined", undefined],
  ])("records a thrown value that is %s as an unknown error", (_label, thrown) => {
    const entry = failedRateLimitLogEntry(thrown);
    expect(entry).toStrictEqual({ event: "cart.add.rate_limit_failed", errorName: "UnknownError" });
    expect(JSON.stringify(entry)).not.toContain("203.0.113.7");
  });

  it("does not change the event of a failed add", () => {
    const error = mongoErrorQuotingTheKey();
    expect(failedAddLogEntry(error).event).toBe("cart.add.failed");
    expect(failedRateLimitLogEntry(error).event).toBe("cart.add.rate_limit_failed");
  });
});
