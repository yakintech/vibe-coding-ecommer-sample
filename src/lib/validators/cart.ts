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

/**
 * The guest cart id read from the cookie. It comes back from the browser, so it
 * is parsed like any other input before it reaches a query filter.
 */
export const guestIdSchema = z.string().regex(/^[A-Za-z0-9_-]{16,128}$/);
