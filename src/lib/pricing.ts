/**
 * Shipping and order totals. Pure: the cart page and, later, checkout both
 * price an order here, so they cannot disagree. All amounts are whole kuruş.
 */

/** The shipping rule, in kuruş. The only place these values live. */
export const SHIPPING = {
  /** Flat fee for an order below the threshold: 49,90 TL. */
  fee: 4990,
  /** Subtotal at or above which shipping is free: 750,00 TL. */
  freeThreshold: 75000,
} as const;

/** A priced line as the totals read it. `null` marks a line that cannot be bought; it is left out. */
export type PricedLine = { lineTotal: number | null };

/** The order's totals, in kuruş. Plain and serializable. */
export type OrderTotals = {
  /** Sum of the buyable lines' totals. */
  subtotal: number;
  /** `0` when shipping is free or there is nothing to ship. */
  shipping: number;
  /** `subtotal + shipping`. */
  total: number;
  /**
   * How much more the subtotal needs for free shipping, always above `0`;
   * `null` when shipping is already free or there is nothing to ship.
   */
  freeShippingRemaining: number | null;
};

function assertAmount(value: number): void {
  if (!Number.isSafeInteger(value) || value < 0) {
    throw new RangeError("Line total must be a whole, non-negative number of kuruş.");
  }
}

/**
 * Shipping fee for an order. With no buyable line there is nothing to ship,
 * so the fee is `0`. Otherwise the fee is charged below the threshold and is
 * `0` at or above it; a buyable line priced `0` still has to be shipped.
 */
function shippingFor(subtotal: number, hasBuyableLine: boolean): number {
  if (!hasBuyableLine) return 0;
  return subtotal >= SHIPPING.freeThreshold ? 0 : SHIPPING.fee;
}

/**
 * Totals an order from its priced lines. Lines whose `lineTotal` is `null`
 * are not buyable and count for nothing, not even toward shipping.
 *
 * Throws a `RangeError` for a line total that is not a whole, non-negative
 * number: an order is never totalled from an amount we cannot trust.
 */
export function calculateOrderTotals(lines: readonly PricedLine[]): OrderTotals {
  let subtotal = 0;
  let hasBuyableLine = false;
  for (const line of lines) {
    if (line.lineTotal === null) continue;
    assertAmount(line.lineTotal);
    subtotal += line.lineTotal;
    hasBuyableLine = true;
  }
  assertAmount(subtotal);

  const shipping = shippingFor(subtotal, hasBuyableLine);
  return {
    subtotal,
    shipping,
    total: subtotal + shipping,
    freeShippingRemaining:
      hasBuyableLine && subtotal < SHIPPING.freeThreshold ? SHIPPING.freeThreshold - subtotal : null,
  };
}
