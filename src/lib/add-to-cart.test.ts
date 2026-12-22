import { describe, expect, it } from "vitest";
import { MAX_QUANTITY_PER_LINE } from "@/lib/cart";
import { addToCartMessage, CART_ERROR_MESSAGE } from "@/lib/cart-feedback";
import {
  addToCartButtonState,
  addToCartStatus,
  clampQuantity,
  describeQuantity,
  isColorChoiceLocked,
  lockedColorsNotice,
  MAX_QUANTITY,
  MIN_QUANTITY,
  normalizeQuantity,
  SELECT_SIZE_HINT,
  SOLD_OUT_HINT,
  stepQuantity,
} from "./add-to-cart";

function expectInRange(quantity: number) {
  expect(Number.isInteger(quantity)).toBe(true);
  expect(quantity).toBeGreaterThanOrEqual(MIN_QUANTITY);
  expect(quantity).toBeLessThanOrEqual(MAX_QUANTITY);
}

describe("quantity range", () => {
  it("starts at one", () => {
    expect(MIN_QUANTITY).toBe(1);
  });

  it("stops at the cart's per-line limit", () => {
    expect(MAX_QUANTITY).toBe(MAX_QUANTITY_PER_LINE);
  });
});

describe("clampQuantity", () => {
  it.each([
    ["the lower bound", MIN_QUANTITY, MIN_QUANTITY],
    ["a value inside the range", 3, 3],
    ["the upper bound", MAX_QUANTITY_PER_LINE, MAX_QUANTITY_PER_LINE],
    ["zero, raised to the lower bound", 0, MIN_QUANTITY],
    ["a negative value, raised to the lower bound", -5, MIN_QUANTITY],
    ["one above the upper bound, lowered to it", MAX_QUANTITY_PER_LINE + 1, MAX_QUANTITY_PER_LINE],
    ["a huge value, lowered to the upper bound", 1e12, MAX_QUANTITY_PER_LINE],
  ])("keeps %s", (_label, value, expected) => {
    expect(clampQuantity(value)).toBe(expected);
  });

  it.each([
    ["a fraction", 2.5],
    ["a negative fraction", -0.5],
    ["NaN", Number.NaN],
    ["Infinity", Infinity],
    ["-Infinity", -Infinity],
  ])("turns %s into a whole quantity inside the range", (_label, value) => {
    expectInRange(clampQuantity(value));
  });
});

describe("normalizeQuantity", () => {
  it.each([
    ["one", "1", 1],
    ["a value inside the range", "4", 4],
    ["the upper bound", String(MAX_QUANTITY_PER_LINE), MAX_QUANTITY_PER_LINE],
    ["one above the upper bound", String(MAX_QUANTITY_PER_LINE + 1), MAX_QUANTITY_PER_LINE],
    ["a very long number", "99999999999999999999999", MAX_QUANTITY_PER_LINE],
    ["zero", "0", MIN_QUANTITY],
    ["an empty field", "", MIN_QUANTITY],
  ])("reads %s", (_label, text, expected) => {
    expect(normalizeQuantity(text)).toBe(expected);
  });

  it.each([
    ["only spaces", "   "],
    ["a negative number", "-3"],
    ["a decimal", "1.5"],
    ["a Turkish decimal", "1,5"],
    ["exponent notation", "1e1"],
    ["a hexadecimal number", "0x5"],
    ["letters", "abc"],
    ["Turkish letters", "iki ğış"],
    ["Infinity", "Infinity"],
    ["NaN", "NaN"],
  ])("turns %s into a whole quantity inside the range", (_label, text) => {
    expectInRange(normalizeQuantity(text));
  });
});

describe("stepQuantity", () => {
  it.each([
    ["raises a quantity by one", "3", 1, 4],
    ["lowers a quantity by one", "3", -1, 2],
    ["reaches the upper bound from one below it", String(MAX_QUANTITY_PER_LINE - 1), 1, MAX_QUANTITY_PER_LINE],
    ["does not go above the upper bound", String(MAX_QUANTITY_PER_LINE), 1, MAX_QUANTITY_PER_LINE],
    ["reaches one from two", "2", -1, MIN_QUANTITY],
    ["does not go below one", "1", -1, MIN_QUANTITY],
    ["lowers an over-the-limit entry to the upper bound at most", "50", 1, MAX_QUANTITY_PER_LINE],
  ])("%s", (_label, text, step, expected) => {
    expect(stepQuantity(text, step as -1 | 1)).toBe(expected);
  });

  it.each([
    ["an empty field", ""],
    ["a negative entry", "-4"],
    ["letters", "abc"],
  ])("keeps the quantity in range when stepping down from %s", (_label, text) => {
    expectInRange(stepQuantity(text, -1));
  });

  it.each([
    ["an empty field", ""],
    ["a negative entry", "-4"],
    ["letters", "abc"],
  ])("keeps the quantity in range when stepping up from %s", (_label, text) => {
    expectInRange(stepQuantity(text, 1));
  });
});

describe("describeQuantity", () => {
  it("cannot decrease at one", () => {
    expect(describeQuantity("1")).toEqual({ canDecrease: false, canIncrease: true });
  });

  it("can go both ways inside the range", () => {
    expect(describeQuantity("5")).toEqual({ canDecrease: true, canIncrease: true });
  });

  it("can still increase one below the upper bound", () => {
    expect(describeQuantity(String(MAX_QUANTITY_PER_LINE - 1))).toEqual({
      canDecrease: true,
      canIncrease: true,
    });
  });

  it("cannot increase at the upper bound", () => {
    expect(describeQuantity(String(MAX_QUANTITY_PER_LINE))).toEqual({
      canDecrease: true,
      canIncrease: false,
    });
  });

  it("cannot increase when the entry is above the upper bound", () => {
    expect(describeQuantity(String(MAX_QUANTITY_PER_LINE + 1)).canIncrease).toBe(false);
  });

  it.each([
    ["an empty field", ""],
    ["zero", "0"],
    ["a negative entry", "-2"],
  ])("cannot decrease below one from %s", (_label, text) => {
    expect(describeQuantity(text).canDecrease).toBe(false);
  });
});

describe("addToCartButtonState", () => {
  it("is enabled for an in-stock variant", () => {
    expect(addToCartButtonState({ stock: "in-stock", pending: false, interactive: true })).toEqual({
      disabled: false,
      label: "Sepete ekle",
      hint: null,
    });
  });

  it("asks for a size and stays disabled when no size is chosen on an interactive page", () => {
    expect(addToCartButtonState({ stock: "unknown", pending: false, interactive: true })).toEqual({
      disabled: true,
      label: "Sepete ekle",
      hint: SELECT_SIZE_HINT,
    });
  });

  it("does not lock the button for a missing size before the page is interactive", () => {
    expect(
      addToCartButtonState({ stock: "unknown", pending: false, interactive: false }).disabled,
    ).toBe(false);
  });

  it.each([true, false])(
    "is disabled with a visible reason for a sold-out variant (interactive: %s)",
    (interactive) => {
      const state = addToCartButtonState({ stock: "sold-out", pending: false, interactive });
      expect(state.disabled).toBe(true);
      expect(state.hint).toBe(SOLD_OUT_HINT);
    },
  );

  it.each([
    ["an in-stock variant on an interactive page", "in-stock", true],
    ["an in-stock variant before hydration", "in-stock", false],
    ["no chosen size on an interactive page", "unknown", true],
    ["no chosen size before hydration", "unknown", false],
    ["a sold-out variant", "sold-out", true],
  ] as const)("cannot be pressed again while a request runs for %s", (_label, stock, interactive) => {
    const state = addToCartButtonState({ stock, pending: true, interactive });
    expect(state.disabled).toBe(true);
    expect(state.label).not.toBe("Sepete ekle");
  });

  it.each([SELECT_SIZE_HINT, SOLD_OUT_HINT])("gives the reason %j as Turkish text without a number", (hint) => {
    expect(hint.trim()).not.toBe("");
    expect(hint).not.toMatch(/\d/);
  });
});

describe("addToCartStatus", () => {
  it("shows nothing before the first submission", () => {
    expect(addToCartStatus(null)).toBeNull();
  });

  it("confirms a successful add with the cart's item count", () => {
    const status = addToCartStatus({ ok: true, itemCount: 3 });
    expect(status?.tone).toBe("success");
    expect(status?.text).toContain("3");
  });

  it.each([
    addToCartMessage("out-of-stock"),
    addToCartMessage("insufficient-stock"),
    addToCartMessage("line-limit-reached"),
    addToCartMessage("not-found"),
    addToCartMessage("invalid-input"),
    CART_ERROR_MESSAGE,
  ])("shows the server's refusal %j word for word as an error", (message) => {
    expect(addToCartStatus({ ok: false, message })).toEqual({ tone: "error", text: message });
  });

  it("shows the server's message untouched when it holds Turkish characters and spaces", () => {
    const message = "  İstediğiniz adet için yeterli stok yok: çorap, şapka, ığdır, öğe, ü  ";
    expect(addToCartStatus({ ok: false, message })?.text).toBe(message);
  });
});

describe("isColorChoiceLocked", () => {
  it("locks every color but the selected one until the page is interactive", () => {
    expect(isColorChoiceLocked({ interactive: false, isSelected: false })).toBe(true);
    expect(isColorChoiceLocked({ interactive: false, isSelected: true })).toBe(false);
  });

  it("lets any color be picked once the page is interactive", () => {
    expect(isColorChoiceLocked({ interactive: true, isSelected: false })).toBe(false);
    expect(isColorChoiceLocked({ interactive: true, isSelected: true })).toBe(false);
  });
});

describe("addToCartStatus visibility", () => {
  const added = { ok: true, itemCount: 2 } as const;
  const refused = { ok: false, message: "İstediğiniz adet için yeterli stok yok." } as const;

  it.each([
    ["a previous success", added],
    ["a previous refusal", refused],
  ])("shows nothing for %s while a new submission is in flight", (_label, state) => {
    expect(addToCartStatus(state, { pending: true })).toBeNull();
  });

  it.each([
    ["a success", added],
    ["a refusal", refused],
  ])("shows nothing for %s once the choice it was about has changed", (_label, state) => {
    expect(addToCartStatus(state, { stale: true })).toBeNull();
  });

  it("shows the answer again once the submission has settled", () => {
    expect(addToCartStatus(refused, { pending: false, stale: false })).toEqual({
      tone: "error",
      text: refused.message,
    });
  });
});

describe("lockedColorsNotice", () => {
  it("names the one color that can be added and gives no stock count", () => {
    const notice = lockedColorsNotice("Lacivert");
    expect(notice).toContain("Lacivert");
    expect(notice).not.toMatch(/\d/);
  });
});
