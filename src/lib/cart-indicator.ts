/** The badge shows counts up to this; anything above is "99+". */
export const MAX_BADGE_COUNT = 99;

export const CART_INDICATOR_TEXT = "Sepet";

export type CartIndicatorView = {
  /** The number on the badge, or `null` when no badge is shown. */
  badge: string | null;
  /** What a screen reader reads: always the real count, never "99+". */
  label: string;
};

function isPositiveCount(count: number | null): count is number {
  return count !== null && Number.isSafeInteger(count) && count > 0;
}

/** The badge text for a count: the number up to `MAX_BADGE_COUNT`, "99+" above it, `null` for none. */
export function formatCartBadge(count: number | null): string | null {
  if (!isPositiveCount(count)) return null;
  return count > MAX_BADGE_COUNT ? `${MAX_BADGE_COUNT}+` : String(count);
}

/**
 * What the header's cart indicator shows. `count` is `null` when it is not
 * known (still loading, or the read failed); an empty or missing cart is `0`.
 * Both look the same: "Sepet" without a count, so a failed read never claims
 * the cart is empty.
 */
export function describeCartIndicator(count: number | null): CartIndicatorView {
  if (!isPositiveCount(count)) return { badge: null, label: CART_INDICATOR_TEXT };
  return { badge: formatCartBadge(count), label: `${CART_INDICATOR_TEXT}, ${count} ürün` };
}
