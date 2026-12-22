import { describe, expect, it } from "vitest";
import {
  CART_INDICATOR_TEXT,
  describeCartIndicator,
  formatCartBadge,
  MAX_BADGE_COUNT,
} from "./cart-indicator";

describe("formatCartBadge", () => {
  it.each([
    ["a single unit", 1, "1"],
    ["a mid-range count", 3, "3"],
    ["the largest count shown in full", MAX_BADGE_COUNT, String(MAX_BADGE_COUNT)],
    ["one above the largest count", MAX_BADGE_COUNT + 1, `${MAX_BADGE_COUNT}+`],
    ["a count far above it", 150, `${MAX_BADGE_COUNT}+`],
  ])("shows %s as %j", (_label, count, badge) => {
    expect(formatCartBadge(count)).toBe(badge);
  });

  it("caps the badge at 99+", () => {
    expect(MAX_BADGE_COUNT).toBe(99);
    expect(formatCartBadge(100)).toBe("99+");
  });

  it.each([
    ["an empty cart", 0],
    ["an unknown count", null],
    ["a negative count", -2],
    ["a fractional count", 1.5],
    ["NaN", Number.NaN],
    ["Infinity", Number.POSITIVE_INFINITY],
  ])("shows no badge for %s", (_label, count) => {
    expect(formatCartBadge(count)).toBeNull();
  });
});

describe("describeCartIndicator", () => {
  it("is just the word for the cart when the cart is empty", () => {
    expect(describeCartIndicator(0)).toStrictEqual({ badge: null, label: "Sepet" });
  });

  it("looks the same when the count is unknown, so a failed read never claims an empty cart", () => {
    expect(describeCartIndicator(null)).toStrictEqual(describeCartIndicator(0));
    expect(describeCartIndicator(null)).toStrictEqual({ badge: null, label: CART_INDICATOR_TEXT });
  });

  it.each([
    ["one unit", 1, "1", "Sepet, 1 ürün"],
    ["2 t-shirts and 1 pair of socks", 3, "3", "Sepet, 3 ürün"],
    ["the largest count shown in full", 99, "99", "Sepet, 99 ürün"],
    ["one above the badge cap", 100, "99+", "Sepet, 100 ürün"],
    ["a count far above the badge cap", 150, "99+", "Sepet, 150 ürün"],
  ])("for %s shows the badge and reads the real count aloud", (_label, count, badge, label) => {
    expect(describeCartIndicator(count)).toStrictEqual({ badge, label });
  });

  it("never reads 99+ aloud", () => {
    expect(describeCartIndicator(1000).label).not.toContain("+");
    expect(describeCartIndicator(1000).label).toBe("Sepet, 1000 ürün");
  });

  it.each([
    ["a negative count", -1],
    ["a fractional count", 2.5],
    ["NaN", Number.NaN],
  ])("treats %s as no count", (_label, count) => {
    expect(describeCartIndicator(count)).toStrictEqual({ badge: null, label: "Sepet" });
  });

  it("is plain and serializable", () => {
    const view = describeCartIndicator(150);
    expect(structuredClone(view)).toStrictEqual(view);
  });
});
