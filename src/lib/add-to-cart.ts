import { MAX_QUANTITY_PER_LINE } from "@/lib/cart";
import type { VariantSelectionView } from "@/lib/variant-selection";

/** What the add-to-cart Server Action answers. Nothing but a count or a customer-facing message. */
export type AddToCartActionResult =
  | { ok: true; /** Total units in the cart after the add. */ itemCount: number }
  | { ok: false; message: string };

/** The form's state: `null` until the first submission has an answer. */
export type AddToCartFormState = AddToCartActionResult | null;

export const MIN_QUANTITY = 1;
/** The quantity picker stops where the cart line does. */
export const MAX_QUANTITY = MAX_QUANTITY_PER_LINE;

const WHOLE_NUMBER = /^\d+$/;

/** Brings any number into `MIN_QUANTITY..MAX_QUANTITY`. Fractions are cut, anything not finite is `MIN_QUANTITY`. */
export function clampQuantity(value: number): number {
  if (!Number.isFinite(value)) return MIN_QUANTITY;
  return Math.min(MAX_QUANTITY, Math.max(MIN_QUANTITY, Math.trunc(value)));
}

/**
 * The quantity field holds text so the customer can clear it and type a new
 * number. This turns whatever is in it into a valid quantity: empty or
 * non-numeric text falls back to `MIN_QUANTITY`, numbers are clamped.
 */
export function normalizeQuantity(text: string): number {
  const trimmed = text.trim();
  return WHOLE_NUMBER.test(trimmed) ? clampQuantity(Number(trimmed)) : MIN_QUANTITY;
}

/** The quantity after pressing the minus (`-1`) or plus (`+1`) button, never leaving the range. */
export function stepQuantity(text: string, step: -1 | 1): number {
  return clampQuantity(normalizeQuantity(text) + step);
}

export type QuantityControls = { canDecrease: boolean; canIncrease: boolean };

/** Whether the minus and plus buttons do anything for the quantity in the field. */
export function describeQuantity(text: string): QuantityControls {
  const quantity = normalizeQuantity(text);
  return { canDecrease: quantity > MIN_QUANTITY, canIncrease: quantity < MAX_QUANTITY };
}

export type AddToCartButtonState = {
  disabled: boolean;
  label: string;
  /** Why the customer cannot add right now, shown next to the button. */
  hint: string | null;
};

export const SELECT_SIZE_HINT = "Sepete eklemek için beden seçin.";
export const SOLD_OUT_HINT = "Seçtiğiniz beden tükendi.";

/**
 * Whether "Sepete ekle" can be pressed. Until the page is interactive the
 * size choice lives only in the HTML form, so the button stays enabled and the
 * browser's `required` check on the size radios is what stops an add without
 * a size. These checks are only a convenience; the action decides.
 */
export function addToCartButtonState({
  stock,
  pending,
  interactive,
}: {
  stock: VariantSelectionView["stock"];
  pending: boolean;
  interactive: boolean;
}): AddToCartButtonState {
  const label = pending ? "Ekleniyor…" : "Sepete ekle";
  if (stock === "sold-out") return { disabled: true, label, hint: SOLD_OUT_HINT };
  if (stock === "unknown") return { disabled: interactive || pending, label, hint: SELECT_SIZE_HINT };
  return { disabled: pending, label, hint: null };
}

/**
 * Whether a color option is locked. The sizes on the page belong to one color
 * and only follow a color change once the page is interactive. Until then
 * another color cannot be picked: the form would still post a size of the
 * first color and the wrong variant would land in the cart.
 */
export function isColorChoiceLocked({
  interactive,
  isSelected,
}: {
  interactive: boolean;
  isSelected: boolean;
}): boolean {
  return !interactive && !isSelected;
}

/** Shown where JavaScript is off and the other colors therefore stay locked. */
export function lockedColorsNotice(selectedColor: string): string {
  return `Tarayıcınızda JavaScript kapalı olduğu için yalnızca ${selectedColor} rengi sepete eklenebilir.`;
}

export type AddToCartStatus = { tone: "success" | "error"; text: string };

/**
 * The message shown after the action answers, or `null` when there is nothing
 * to say: before the first submission, while a submission is in flight (the
 * state still holds the previous answer then), and once the customer has
 * changed the choice the answer was about.
 */
export function addToCartStatus(
  state: AddToCartFormState,
  { pending = false, stale = false }: { pending?: boolean; stale?: boolean } = {},
): AddToCartStatus | null {
  if (state === null || pending || stale) return null;
  if (state.ok) {
    return {
      tone: "success",
      text: `Ürün sepete eklendi. Sepetinizde toplam ${state.itemCount} adet ürün var.`,
    };
  }
  return { tone: "error", text: state.message };
}
