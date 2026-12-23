import { describe, expect, it } from "vitest";
import { MAX_CART_LINES, MAX_QUANTITY_PER_LINE } from "@/lib/cart";
import {
  addToCartMessage,
  CART_ERROR_MESSAGE,
  CART_REMOVE_ERROR_MESSAGE,
  CART_UPDATE_ERROR_MESSAGE,
  failedAddLogEntry,
  failedCountLogEntry,
  failedRemoveLogEntry,
  failedUpdateLogEntry,
  failedViewLogEntry,
  rejectedAddLogEntry,
  rejectedRemoveLogEntry,
  rejectedUpdateLogEntry,
  removeCartLineMessage,
  setCartLineQuantityMessage,
  type AddToCartFailure,
  type RemoveCartLineFailure,
  type SetCartLineQuantityFailure,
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

const UPDATE_REASONS: SetCartLineQuantityFailure[] = [
  "invalid-input",
  "not-in-cart",
  "not-found",
  "out-of-stock",
  "insufficient-stock",
  "line-limit-reached",
];

const REMOVE_REASONS: RemoveCartLineFailure[] = ["invalid-input", "not-in-cart"];

const TURKISH_LETTER = /[çğıöşüÇĞİÖŞÜ]/;

describe("setCartLineQuantityMessage", () => {
  it.each(UPDATE_REASONS)("gives %s a Turkish customer-facing sentence, not the reason code", (reason) => {
    const message = setCartLineQuantityMessage(reason);
    expect(message.trim().length).toBeGreaterThan(10);
    expect(message).not.toContain(reason);
    expect(message).toMatch(/[.!]$/);
    expect(message).toMatch(TURKISH_LETTER);
  });

  it("gives every reason its own message", () => {
    const messages = UPDATE_REASONS.map((reason) => setCartLineQuantityMessage(reason));
    expect(new Set(messages).size).toBe(UPDATE_REASONS.length);
  });

  it.each(["not-in-cart", "not-found", "out-of-stock", "insufficient-stock"] as const)(
    "puts no number at all in the %s message",
    (reason) => {
      expect(numbersIn(setCartLineQuantityMessage(reason))).toEqual([]);
    },
  );

  it.each(["invalid-input", "line-limit-reached"] as const)(
    "names no number other than the allowed range in the %s message",
    (reason) => {
      for (const n of numbersIn(setCartLineQuantityMessage(reason))) {
        expect([1, MAX_QUANTITY_PER_LINE]).toContain(n);
      }
    },
  );

  it("names the per-line limit when it is reached", () => {
    expect(numbersIn(setCartLineQuantityMessage("line-limit-reached"))).toContain(
      MAX_QUANTITY_PER_LINE,
    );
  });

  it.each(["something-new", "", "__proto__", "constructor", "toString"])(
    "falls back to the general update message for the unknown reason %j",
    (reason) => {
      expect(setCartLineQuantityMessage(reason as unknown as SetCartLineQuantityFailure)).toBe(
        CART_UPDATE_ERROR_MESSAGE,
      );
    },
  );
});

describe("removeCartLineMessage", () => {
  it.each(REMOVE_REASONS)("gives %s a Turkish customer-facing sentence without numbers", (reason) => {
    const message = removeCartLineMessage(reason);
    expect(message.trim().length).toBeGreaterThan(10);
    expect(message).not.toContain(reason);
    expect(message).toMatch(/[.!]$/);
    expect(message).toMatch(TURKISH_LETTER);
    expect(numbersIn(message)).toEqual([]);
  });

  it("says the same about a missing line as a refused quantity change does", () => {
    expect(removeCartLineMessage("not-in-cart")).toBe(setCartLineQuantityMessage("not-in-cart"));
  });

  it.each(["something-new", "", "__proto__", "constructor", "toString"])(
    "falls back to the general removal message for the unknown reason %j",
    (reason) => {
      expect(removeCartLineMessage(reason as unknown as RemoveCartLineFailure)).toBe(
        CART_REMOVE_ERROR_MESSAGE,
      );
    },
  );
});

describe("CART_UPDATE_ERROR_MESSAGE and CART_REMOVE_ERROR_MESSAGE", () => {
  it.each([
    ["update", CART_UPDATE_ERROR_MESSAGE],
    ["remove", CART_REMOVE_ERROR_MESSAGE],
  ])("the %s message is a Turkish sentence with no number and no technical detail", (_label, message) => {
    expect(message.trim().length).toBeGreaterThan(10);
    expect(message).toMatch(TURKISH_LETTER);
    expect(numbersIn(message)).toEqual([]);
    expect(message).not.toMatch(/mongo|error|exception|stack|E11000/i);
  });

  it("differ from each other and from the add message", () => {
    expect(new Set([CART_ERROR_MESSAGE, CART_UPDATE_ERROR_MESSAGE, CART_REMOVE_ERROR_MESSAGE]).size).toBe(3);
  });
});

describe("rejectedUpdateLogEntry", () => {
  it.each(UPDATE_REASONS)("records the reason %s and a known SKU", (reason) => {
    expect(rejectedUpdateLogEntry(reason, SKU)).toStrictEqual({
      event: "cart.update.rejected",
      reason,
      sku: SKU,
    });
  });

  it("has no sku key when no SKU is given", () => {
    expect(rejectedUpdateLogEntry("not-found")).toStrictEqual({
      event: "cart.update.rejected",
      reason: "not-found",
    });
  });

  it("is plain and serializable", () => {
    const entry = rejectedUpdateLogEntry("insufficient-stock", SKU);
    expect(JSON.parse(JSON.stringify(entry))).toStrictEqual(entry);
  });
});

describe("rejectedRemoveLogEntry", () => {
  it.each(REMOVE_REASONS)("records only the event and the reason %s", (reason) => {
    expect(rejectedRemoveLogEntry(reason)).toStrictEqual({ event: "cart.remove.rejected", reason });
  });
});

describe.each([
  ["failedUpdateLogEntry", failedUpdateLogEntry, "cart.update.failed"],
  ["failedRemoveLogEntry", failedRemoveLogEntry, "cart.remove.failed"],
] as const)("%s", (_name, entryFor, event) => {
  function mongoErrorQuotingTheCart() {
    const error = new Error(
      `Plan executor error :: caused by :: guestId "${GUEST_ID}" mongodb://app:s3cret@db.internal:27017/ecommerce`,
    );
    error.name = "MongoServerError";
    return Object.assign(error, { code: 2, keyValue: { guestId: GUEST_ID } });
  }

  it("keeps only the event, the error name and the code", () => {
    expect(entryFor(mongoErrorQuotingTheCart())).toStrictEqual({
      event,
      errorName: "MongoServerError",
      errorCode: 2,
    });
  });

  it("leaves the message, the stack, the cart id and the connection string out", () => {
    const logged = JSON.stringify(entryFor(mongoErrorQuotingTheCart()));
    expect(logged).not.toContain(GUEST_ID);
    expect(logged).not.toContain("Plan executor");
    expect(logged).not.toContain("mongodb://");
    expect(logged).not.toContain("s3cret");
    expect(logged).not.toContain("cart-feedback.test");
  });

  it.each([
    ["a string", `cart ${GUEST_ID} is broken`],
    ["a plain object with a message", { message: `cart ${GUEST_ID} is broken` }],
    ["null", null],
  ])("records a thrown value that is %s as an unknown error", (_label, thrown) => {
    expect(entryFor(thrown)).toStrictEqual({ event, errorName: "UnknownError" });
  });
});
