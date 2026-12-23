import { clampQuantity, MAX_QUANTITY, MIN_QUANTITY } from "@/lib/add-to-cart";
import type { CartLineFormState } from "@/lib/cart";
import type { CartLineStatus, CartView, CartViewLine } from "@/lib/cart-view";
import { formatPrice } from "@/lib/money";
import type { OrderTotals } from "@/lib/pricing";

/** Address of the cart page. The header's cart indicator links here. */
export const CART_PATH = "/sepet";

/** Shown in place of the name of a product that no longer exists. */
export const MISSING_PRODUCT_NAME = "Bu ürün artık satışta değil";

/** Tones a cart line badge can take; each is a `Badge` tone. */
export type CartLineBadgeTone = "warning" | "danger" | "neutral";

export type CartLineBadge = { label: string; tone: CartLineBadgeTone };

/** The badge a line carries for its status, or `null` for a line that can be bought as it is. */
export function cartLineBadge(status: CartLineStatus): CartLineBadge | null {
  switch (status) {
    case "insufficient-stock":
      return { label: "Stokta yeterli adet yok", tone: "warning" };
    case "out-of-stock":
      return { label: "Stokta yok", tone: "danger" };
    case "unavailable":
      return { label: "Satışta değil", tone: "neutral" };
    default:
      return null;
  }
}

/** The line's product name, or the fallback text when the product is gone. */
export function cartLineTitle(line: Pick<CartViewLine, "name">): string {
  return line.name ?? MISSING_PRODUCT_NAME;
}

/** Link to the product page, or `null` when the product is not on sale (its page is a 404). */
export function cartLineHref(line: Pick<CartViewLine, "slug">): string | null {
  return line.slug === null ? null : `/urun/${encodeURIComponent(line.slug)}`;
}

/** "Renk: Siyah · Beden: M", leaving out whichever is unknown; `null` when both are. */
export function cartLineVariantText(line: Pick<CartViewLine, "color" | "size">): string | null {
  const parts: string[] = [];
  if (line.color !== null) parts.push(`Renk: ${line.color}`);
  if (line.size !== null) parts.push(`Beden: ${line.size}`);
  return parts.length === 0 ? null : parts.join(" · ");
}

/** "3 ürün": every unit in the cart. */
export function cartItemCountText(itemCount: number): string {
  return `${itemCount} ürün`;
}

/** Label of the summary's subtotal row. */
export const SUBTOTAL_LABEL = "Ara toplam";

/** Label of the summary's shipping row. */
export const SHIPPING_LABEL = "Kargo";

/** Shown in the shipping row in place of an amount when shipping is free. */
export const FREE_SHIPPING_TEXT = "Ücretsiz";

/** Label of the summary's grand total row. */
export const ORDER_TOTAL_LABEL = "Genel toplam";

/** Shown in the shipping row when no line can be bought, so there is nothing to ship. */
export const NO_SHIPPING_TEXT = "—";

/**
 * What the shipping row shows: `NO_SHIPPING_TEXT` when no line can be bought,
 * `FREE_SHIPPING_TEXT` when the fee is `0`, otherwise `null` and the row shows
 * the fee as a price.
 */
export function shippingText(
  cart: Pick<OrderTotals, "shipping"> & Pick<CartView, "lines">,
): string | null {
  if (!cart.lines.some((line) => line.lineTotal !== null)) return NO_SHIPPING_TEXT;
  return cart.shipping === 0 ? FREE_SHIPPING_TEXT : null;
}

/** "Ücretsiz kargoya ₺250,10 kaldı", or `null` when shipping is already free or there is nothing to ship. */
export function freeShippingRemainingText(
  totals: Pick<OrderTotals, "freeShippingRemaining">,
): string | null {
  if (totals.freeShippingRemaining === null) return null;
  return `Ücretsiz kargoya ${formatPrice(totals.freeShippingRemaining)} kaldı`;
}

/**
 * The summary's notice about lines that need attention, or `null` when there
 * are none. It only says what is true of this cart: out-of-stock and
 * unavailable lines are left out of the subtotal, while insufficient-stock
 * lines are counted at their quantity.
 */
export function cartIssuesNotice(view: Pick<CartView, "lines">): string | null {
  const hasExcluded = view.lines.some(
    (line) => line.status === "out-of-stock" || line.status === "unavailable",
  );
  const hasShort = view.lines.some((line) => line.status === "insufficient-stock");
  if (!hasExcluded && !hasShort) return null;

  const parts = ["Sepetinizde ilgilenmeniz gereken ürünler var."];
  if (hasExcluded) parts.push("Stokta olmayan ve satışta olmayan ürünler ara toplama eklenmedi.");
  if (hasShort) parts.push("Bazı ürünlerde istediğiniz adet kadar stok yok; adetleri gözden geçirin.");
  return parts.join(" ");
}

/**
 * Whether the line's quantity can be changed on the cart page. Lines that are
 * out of stock or no longer sold can only be removed; an insufficient-stock
 * line can be lowered.
 */
export function canChangeCartLineQuantity(status: CartLineStatus): boolean {
  return status === "available" || status === "insufficient-stock";
}

/** The quantities the line's picker offers: `MIN_QUANTITY..MAX_QUANTITY`. */
export function cartLineQuantityOptions(): number[] {
  return Array.from({ length: MAX_QUANTITY - MIN_QUANTITY + 1 }, (_, index) => MIN_QUANTITY + index);
}

/**
 * The picker's preselected quantity: the line's own, brought into the range
 * the picker offers so a stored quantity outside it still shows a valid choice.
 */
export function cartLineQuantityDefault(quantity: number): number {
  return clampQuantity(quantity);
}

/**
 * Accessible names of a line's controls. Each starts or ends with the visible
 * text ("Adet", "Güncelle", "Kaldır") so voice control users can say what
 * they see, and names the product so the lines can be told apart.
 */
export type CartLineControlLabels = {
  quantity: string;
  update: string;
  remove: string;
};

export function cartLineControlLabels(line: Pick<CartViewLine, "name">): CartLineControlLabels {
  if (line.name === null) {
    return {
      quantity: "Adet",
      update: "Adedi güncelle",
      remove: "Satışta olmayan ürünü sepetten kaldır",
    };
  }
  return {
    quantity: `Adet, ${line.name}`,
    update: `${line.name} adedini güncelle`,
    remove: `${line.name} ürününü sepetten kaldır`,
  };
}

/** Which of a line's two forms was submitted last. */
export type CartLineSubmission = "quantity" | "remove";

export type CartLineStatusMessage = { tone: "success" | "error"; text: string };

export const CART_LINE_UPDATED_TEXT = "Adet güncellendi.";

/**
 * What the line says about the last submitted form's answer, or `null` when
 * there is nothing to say: before any submission, while a request is in
 * flight, and while the last submitted form has no answer yet. A successful
 * removal needs no message: the line leaves the page.
 */
export function cartLineStatusMessage({
  quantityState,
  removeState,
  last,
  pending,
}: {
  quantityState: CartLineFormState;
  removeState: CartLineFormState;
  last: CartLineSubmission | null;
  pending: boolean;
}): CartLineStatusMessage | null {
  if (pending || last === null) return null;
  const state = last === "quantity" ? quantityState : removeState;
  if (state === null) return null;
  if (!state.ok) return { tone: "error", text: state.message };
  return last === "quantity" ? { tone: "success", text: CART_LINE_UPDATED_TEXT } : null;
}
