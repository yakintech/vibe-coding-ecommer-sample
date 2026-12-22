import { z } from "zod";
import { MAX_QUANTITY_PER_LINE } from "@/lib/cart";

/**
 * What a customer may send to add a variant to the cart. Price, product id and
 * cart id are never taken from input; unknown keys are dropped.
 */
export const addToCartInputSchema = z.object({
  sku: z.string().trim().min(1).max(64),
  quantity: z.number().int().min(1).max(MAX_QUANTITY_PER_LINE),
});

export type AddToCartInput = z.infer<typeof addToCartInputSchema>;

const FORM_QUANTITY = /^\d{1,3}$/;

/**
 * Picks `sku` and `quantity` out of a submitted add-to-cart form, ready for
 * `addToCartInputSchema`. Every other field is left behind. Form values are
 * text, so a quantity made only of digits becomes a number; anything else is
 * passed on as it came and the schema refuses it. Input that is not form data
 * at all becomes `undefined`.
 */
export function addToCartFormInput(formData: unknown): unknown {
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
 * The guest cart id read from the cookie. It comes back from the browser, so it
 * is parsed like any other input before it reaches a query filter.
 */
export const guestIdSchema = z.string().regex(/^[A-Za-z0-9_-]{16,128}$/);
