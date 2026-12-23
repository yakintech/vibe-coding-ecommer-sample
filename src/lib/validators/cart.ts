import { z } from "zod";
import { MAX_QUANTITY_PER_LINE } from "@/lib/cart";

const skuField = z.string().trim().min(1).max(64);
const quantityField = z.number().int().min(1).max(MAX_QUANTITY_PER_LINE);

/**
 * What a customer may send to add a variant to the cart. Price, product id and
 * cart id are never taken from input; unknown keys are dropped.
 */
export const addToCartInputSchema = z.object({
  sku: skuField,
  quantity: quantityField,
});

export type AddToCartInput = z.infer<typeof addToCartInputSchema>;

/**
 * What a customer may send to set the quantity of a line already in the cart.
 * The quantity replaces the line's current one. Cart id, product id and price
 * are never taken from input; unknown keys are dropped.
 */
export const setCartLineQuantityInputSchema = z.object({
  sku: skuField,
  quantity: quantityField,
});

export type SetCartLineQuantityInput = z.infer<typeof setCartLineQuantityInputSchema>;

/**
 * What a customer may send to remove a line from the cart: only its SKU.
 * Unknown keys are dropped.
 */
export const removeCartLineInputSchema = z.object({
  sku: skuField,
});

export type RemoveCartLineInput = z.infer<typeof removeCartLineInputSchema>;

const FORM_QUANTITY = /^\d{1,3}$/;

/** `sku` and `quantity` out of a form; see `addToCartFormInput`. */
function skuAndQuantityFormInput(formData: unknown): unknown {
  if (!(formData instanceof FormData)) return undefined;
  const sku = formData.get("sku");
  const quantity = formData.get("quantity");
  return {
    sku,
    quantity:
      typeof quantity === "string" && FORM_QUANTITY.test(quantity.trim())
        ? Number(quantity.trim())
        : quantity,
  };
}

/**
 * Picks `sku` and `quantity` out of a submitted add-to-cart form, ready for
 * `addToCartInputSchema`. Every other field is left behind. Form values are
 * text, so a quantity made only of digits becomes a number; anything else is
 * passed on as it came and the schema refuses it. Input that is not form data
 * at all becomes `undefined`.
 */
export function addToCartFormInput(formData: unknown): unknown {
  return skuAndQuantityFormInput(formData);
}

/**
 * Picks `sku` and `quantity` out of a submitted cart line quantity form, ready
 * for `setCartLineQuantityInputSchema`. Same rules as `addToCartFormInput`.
 */
export function setCartLineQuantityFormInput(formData: unknown): unknown {
  return skuAndQuantityFormInput(formData);
}

/**
 * Picks `sku` out of a submitted cart line removal form, ready for
 * `removeCartLineInputSchema`. Every other field is left behind. Input that is
 * not form data at all becomes `undefined`.
 */
export function removeCartLineFormInput(formData: unknown): unknown {
  if (!(formData instanceof FormData)) return undefined;
  return { sku: formData.get("sku") };
}

/**
 * The guest cart id read from the cookie. It comes back from the browser, so it
 * is parsed like any other input before it reaches a query filter.
 */
export const guestIdSchema = z.string().regex(/^[A-Za-z0-9_-]{16,128}$/);
