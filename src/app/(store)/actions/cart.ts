"use server";

import { refresh } from "next/cache";
import type { AddToCartActionResult, AddToCartFormState } from "@/lib/add-to-cart";
import {
  addToCartMessage,
  CART_ERROR_MESSAGE,
  CART_RATE_LIMITED_MESSAGE,
  failedAddLogEntry,
  rejectedAddLogEntry,
} from "@/lib/cart-feedback";
import { checkAddToCartRateLimit } from "@/lib/cart-rate-limit";
import { createGuestId, readGuestId, writeGuestId } from "@/lib/cart-session";
import { addToCart } from "@/lib/services/cart";
import { addToCartFormInput, addToCartInputSchema } from "@/lib/validators/cart";

/**
 * Adds a variant to the visitor's guest cart. Takes `{ sku, quantity }` and
 * nothing else: the cart id comes from the cookie, price and stock from the
 * database. The cookie is first written here, on a successful add, so a
 * visitor who only browses gets neither a cookie nor a cart.
 *
 * Limited to 30 adds per client IP per minute. A refused add, or one whose
 * limit could not be checked, changes neither the cart nor the cookie.
 */
export async function addToCartAction(input: unknown): Promise<AddToCartActionResult> {
  const parsed = addToCartInputSchema.safeParse(input);
  if (!parsed.success) {
    console.warn(JSON.stringify(rejectedAddLogEntry("invalid-input")));
    return { ok: false, message: addToCartMessage("invalid-input") };
  }

  // After validation, so malformed requests are refused without a database
  // write; before the cart and the cookie are touched, so a refused request
  // changes neither.
  const rateLimit = await checkAddToCartRateLimit();
  if (rateLimit !== "allowed") {
    return {
      ok: false,
      message: rateLimit === "limited" ? CART_RATE_LIMITED_MESSAGE : CART_ERROR_MESSAGE,
    };
  }

  try {
    const guestId = (await readGuestId()) ?? createGuestId();
    const result = await addToCart({ guestId }, parsed.data);
    if (!result.ok) {
      // An unknown SKU is free text from the client; only log one the catalog has.
      const knownSku = result.reason === "not-found" ? undefined : parsed.data.sku;
      console.warn(JSON.stringify(rejectedAddLogEntry(result.reason, knownSku)));
      return { ok: false, message: addToCartMessage(result.reason) };
    }

    await writeGuestId(guestId);
    // The cart is per-visitor and never cached; rerender what shows it.
    refresh();
    return { ok: true, itemCount: result.itemCount };
  } catch (error) {
    console.error(JSON.stringify(failedAddLogEntry(error)));
    return { ok: false, message: CART_ERROR_MESSAGE };
  }
}

/**
 * The product page's "Sepete ekle" form, for `useActionState`. Works without
 * JavaScript too: the browser posts the form and the page comes back with the
 * result. Only the form's `sku` and `quantity` fields are read; the previous
 * state is ignored, since it comes back from the browser like any other input.
 */
export async function addToCartFormAction(
  _previous: AddToCartFormState,
  formData: FormData,
): Promise<AddToCartActionResult> {
  return addToCartAction(addToCartFormInput(formData));
}
