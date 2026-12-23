/** The most units of one variant a cart line can hold. */
export const MAX_QUANTITY_PER_LINE = 10;

/** The most distinct lines (variants) a cart can hold. */
export const MAX_CART_LINES = 50;

/** An abandoned guest cart is deleted this long after its last change. Matches the cookie lifetime. */
export const GUEST_CART_TTL_SECONDS = 30 * 24 * 60 * 60;

export type CartLine = { sku: string; quantity: number };

/**
 * Why an add was refused. No code carries a stock count. Refusing instead of
 * trimming the quantity still lets a caller find the stock of a variant with
 * fewer than `MAX_QUANTITY_PER_LINE` units by trying quantities; rate limiting
 * the endpoint that calls this is what bounds that.
 */
export type AddToCartRejection =
  | "out-of-stock"
  | "insufficient-stock"
  | "line-limit-reached"
  | "cart-full";

export type AddToCartPlan =
  | { ok: true; action: "increment" | "append"; quantity: number }
  | { ok: false; reason: AddToCartRejection };

/** The highest quantity a line of this variant may reach. */
export function maxLineQuantity(stock: number): number {
  return Math.min(MAX_QUANTITY_PER_LINE, stock);
}

/**
 * Decides what adding `quantity` of `sku` does to a cart with these lines:
 * raise the existing line, append a new one, or refuse. On success `quantity`
 * is the line's new total.
 */
export function planAddToCart(
  lines: readonly CartLine[],
  sku: string,
  quantity: number,
  stock: number,
): AddToCartPlan {
  if (stock <= 0) return { ok: false, reason: "out-of-stock" };

  const existing = lines.find((line) => line.sku === sku);
  const total = (existing?.quantity ?? 0) + quantity;

  // Checked before stock, so a total above the per-line cap says nothing about stock.
  if (total > MAX_QUANTITY_PER_LINE) return { ok: false, reason: "line-limit-reached" };
  if (total > stock) return { ok: false, reason: "insufficient-stock" };
  if (!existing && lines.length >= MAX_CART_LINES) return { ok: false, reason: "cart-full" };

  return { ok: true, action: existing ? "increment" : "append", quantity: total };
}

/**
 * Why setting a line's quantity was refused. Like `AddToCartRejection`, no
 * code carries a stock count.
 */
export type SetLineQuantityRejection =
  | "invalid-input"
  | "out-of-stock"
  | "insufficient-stock"
  | "line-limit-reached";

export type LineQuantityCheck = { ok: true } | { ok: false; reason: SetLineQuantityRejection };

/**
 * Whether a cart line of a variant with `stock` units may hold exactly
 * `quantity`. The quantity replaces the line's current one, so what the line
 * held before does not matter: lowering a line that is above the stock is
 * allowed once the new quantity fits.
 *
 * Fails closed: a quantity that is not a whole number of at least 1 is
 * refused, and a stock that is not a positive number counts as none.
 */
export function checkLineQuantity(quantity: number, stock: number): LineQuantityCheck {
  if (!Number.isSafeInteger(quantity) || quantity < 1) return { ok: false, reason: "invalid-input" };
  if (!(stock > 0)) return { ok: false, reason: "out-of-stock" };
  // Checked before stock, so a quantity above the per-line cap says nothing about stock.
  if (quantity > MAX_QUANTITY_PER_LINE) return { ok: false, reason: "line-limit-reached" };
  if (quantity > stock) return { ok: false, reason: "insufficient-stock" };
  return { ok: true };
}

/** What a cart line Server Action (quantity change, removal) answers. Nothing but a count or a customer-facing message. */
export type CartLineActionResult =
  | { ok: true; /** Total units in the cart after the change. */ itemCount: number }
  | { ok: false; message: string };

/** A cart line form's state for `useActionState`: `null` until the first submission has an answer. */
export type CartLineFormState = CartLineActionResult | null;

/** Total number of units in the cart, across all lines. */
export function countCartItems(lines: readonly CartLine[]): number {
  return lines.reduce((sum, line) => sum + line.quantity, 0);
}

/** A stored cart as read for its count: only the quantities are fetched. */
export type CartQuantities = { items?: readonly { quantity?: unknown }[] | null };

/**
 * Total units in a cart read from the database; `0` when there is no cart.
 * A quantity that is not a positive whole number counts as nothing, so a bad
 * document cannot show a negative or fractional total.
 */
export function cartItemCount(cart: CartQuantities | null | undefined): number {
  if (!cart?.items) return 0;
  return cart.items.reduce((sum, item) => {
    const { quantity } = item;
    return typeof quantity === "number" && Number.isSafeInteger(quantity) && quantity > 0
      ? sum + quantity
      : sum;
  }, 0);
}
