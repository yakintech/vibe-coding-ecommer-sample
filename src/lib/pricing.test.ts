import { readdirSync, readFileSync } from "node:fs";
import { join, relative } from "node:path";
import { describe, expect, it } from "vitest";
import { calculateOrderTotals, SHIPPING, type PricedLine } from "./pricing";

function lines(...totals: (number | null)[]): PricedLine[] {
  return totals.map((lineTotal) => ({ lineTotal }));
}

const NOTHING_TO_SHIP = { subtotal: 0, shipping: 0, total: 0, freeShippingRemaining: null };

describe("SHIPPING", () => {
  it("is a flat 49,90 TL fee, free from a 750,00 TL subtotal, in kuruş", () => {
    expect(SHIPPING).toStrictEqual({ fee: 4990, freeThreshold: 75000 });
  });

  it("is the only place in the app code that holds the fee and the threshold", () => {
    const srcDir = join(__dirname, "..");
    const offenders: string[] = [];
    const walk = (dir: string) => {
      for (const entry of readdirSync(dir, { withFileTypes: true })) {
        const path = join(dir, entry.name);
        if (entry.isDirectory()) {
          walk(path);
          continue;
        }
        if (!/\.tsx?$/.test(entry.name) || entry.name.endsWith(".test.ts")) continue;
        if (path === join(__dirname, "pricing.ts")) continue;
        const source = readFileSync(path, "utf8");
        // The fee and threshold as kuruş literals.
        if (/\b(4990|75000)\b/.test(source)) {
          offenders.push(relative(srcDir, path));
        }
      }
    };
    walk(srcDir);
    expect(offenders).toEqual([]);
  });
});

describe("calculateOrderTotals: nothing to ship", () => {
  it("charges no shipping and has no free-shipping note for an empty order", () => {
    expect(calculateOrderTotals([])).toStrictEqual(NOTHING_TO_SHIP);
  });

  it.each([
    ["one line that cannot be bought", lines(null)],
    ["several lines that cannot be bought", lines(null, null, null)],
  ])("charges nothing for %s", (_label, input) => {
    expect(calculateOrderTotals(input)).toStrictEqual(NOTHING_TO_SHIP);
  });
});

describe("calculateOrderTotals: the shipping threshold", () => {
  it("charges the fee for a 749,99 TL subtotal, one kuruş below the threshold", () => {
    expect(calculateOrderTotals(lines(SHIPPING.freeThreshold - 1))).toStrictEqual({
      subtotal: 74999,
      shipping: 4990,
      total: 79989,
      freeShippingRemaining: 1,
    });
  });

  it("ships for free at exactly a 750,00 TL subtotal", () => {
    expect(calculateOrderTotals(lines(SHIPPING.freeThreshold))).toStrictEqual({
      subtotal: 75000,
      shipping: 0,
      total: 75000,
      freeShippingRemaining: null,
    });
  });

  it("ships for free one kuruş above the threshold", () => {
    expect(calculateOrderTotals(lines(SHIPPING.freeThreshold + 1))).toStrictEqual({
      subtotal: 75001,
      shipping: 0,
      total: 75001,
      freeShippingRemaining: null,
    });
  });

  it("decides on the sum of the lines, not on any single line", () => {
    // Two t-shirts and a pair of socks: no line reaches the threshold alone.
    expect(calculateOrderTotals(lines(39980, 24990, 10030))).toMatchObject({
      subtotal: 75000,
      shipping: 0,
      freeShippingRemaining: null,
    });
    expect(calculateOrderTotals(lines(39980, 24990, 10029))).toMatchObject({
      subtotal: 74999,
      shipping: SHIPPING.fee,
      freeShippingRemaining: 1,
    });
  });

  it("tells how much more is needed for free shipping below the threshold", () => {
    expect(calculateOrderTotals(lines(19990, 4990))).toStrictEqual({
      subtotal: 24980,
      shipping: 4990,
      total: 29970,
      freeShippingRemaining: 50020,
    });
  });
});

describe("calculateOrderTotals: lines that cannot be bought", () => {
  it("leaves them out of the subtotal and the shipping decision", () => {
    // Without the null lines this is below the threshold; they must not push it over.
    expect(calculateOrderTotals(lines(null, 74999, null))).toStrictEqual({
      subtotal: 74999,
      shipping: 4990,
      total: 79989,
      freeShippingRemaining: 1,
    });
  });
});

describe("calculateOrderTotals: a buyable line priced 0", () => {
  it("still charges shipping, since there is something to ship", () => {
    expect(calculateOrderTotals(lines(0))).toStrictEqual({
      subtotal: 0,
      shipping: 4990,
      total: 4990,
      freeShippingRemaining: 75000,
    });
  });

  it("charges shipping when the only buyable line is priced 0 next to lines that cannot be bought", () => {
    expect(calculateOrderTotals(lines(null, 0, null))).toStrictEqual({
      subtotal: 0,
      shipping: 4990,
      total: 4990,
      freeShippingRemaining: 75000,
    });
  });
});

describe("calculateOrderTotals: invariants", () => {
  it.each([
    ["an empty order", lines()],
    ["one line at 0", lines(0)],
    ["one kuruş", lines(1)],
    ["just under the threshold", lines(74999)],
    ["at the threshold", lines(75000)],
    ["far above the threshold", lines(1_000_000, 250_000)],
    ["mixed buyable and not", lines(19999, null, 4999, null)],
  ])("keeps total = subtotal + shipping in whole kuruş for %s", (_label, input) => {
    const totals = calculateOrderTotals(input);
    expect(totals.total).toBe(totals.subtotal + totals.shipping);
    for (const amount of [totals.subtotal, totals.shipping, totals.total]) {
      expect(Number.isSafeInteger(amount)).toBe(true);
      expect(amount).toBeGreaterThanOrEqual(0);
    }
    expect([0, SHIPPING.fee]).toContain(totals.shipping);
    if (totals.freeShippingRemaining !== null) {
      expect(Number.isSafeInteger(totals.freeShippingRemaining)).toBe(true);
      expect(totals.freeShippingRemaining).toBeGreaterThan(0);
      expect(totals.subtotal + totals.freeShippingRemaining).toBe(SHIPPING.freeThreshold);
    }
  });

  it("returns a plain object with only the totals", () => {
    const totals = calculateOrderTotals(lines(19990));
    expect(Object.keys(totals).sort()).toEqual(
      ["freeShippingRemaining", "shipping", "subtotal", "total"].sort(),
    );
    expect(structuredClone(totals)).toStrictEqual(totals);
  });

  it("does not change the lines it is given", () => {
    const input = lines(19990, null, 0);
    const copy = structuredClone(input);
    calculateOrderTotals(input);
    expect(input).toStrictEqual(copy);
  });
});

describe("calculateOrderTotals: amounts it cannot trust", () => {
  it.each([
    ["a negative line total", -1],
    ["a fractional line total", 199.9],
    ["a half kuruş", 0.5],
    ["NaN", Number.NaN],
    ["Infinity", Number.POSITIVE_INFINITY],
    ["a line total beyond the safe integer range", Number.MAX_SAFE_INTEGER + 1],
    ["a numeric string", "19990" as unknown as number],
    ["an operator object", { $gt: 0 } as unknown as number],
    ["undefined", undefined as unknown as number],
  ])("throws for %s instead of totalling it", (_label, lineTotal) => {
    expect(() => calculateOrderTotals(lines(lineTotal))).toThrow(RangeError);
  });

  it("throws when one bad line sits among good ones", () => {
    expect(() => calculateOrderTotals(lines(19990, null, -19990, 75000))).toThrow(RangeError);
  });

  it("throws when the subtotal leaves the safe integer range though every line is safe", () => {
    expect(() =>
      calculateOrderTotals(lines(Number.MAX_SAFE_INTEGER, 1)),
    ).toThrow(RangeError);
    expect(() =>
      calculateOrderTotals(lines(Number.MAX_SAFE_INTEGER, Number.MAX_SAFE_INTEGER)),
    ).toThrow(RangeError);
  });

  it("accepts the largest safe subtotal", () => {
    expect(calculateOrderTotals(lines(Number.MAX_SAFE_INTEGER - 1, 1))).toStrictEqual({
      subtotal: Number.MAX_SAFE_INTEGER,
      shipping: 0,
      total: Number.MAX_SAFE_INTEGER,
      freeShippingRemaining: null,
    });
  });
});
