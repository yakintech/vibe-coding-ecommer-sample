"use server";

import { refresh } from "next/cache";
import type { AddToCartActionResult, AddToCartFormState } from "@/lib/add-to-cart";
import type { CartLineActionResult, CartLineFormState } from "@/lib/cart";
import {
  addToCartMessage,
  CART_ERROR_MESSAGE,
  CART_REMOVE_ERROR_MESSAGE,
  CART_UPDATE_ERROR_MESSAGE,
  failedAddLogEntry,
  failedRemoveLogEntry,
  failedUpdateLogEntry,
  rejectedAddLogEntry,
  rejectedRemoveLogEntry,
  rejectedUpdateLogEntry,
  removeCartLineMessage,
  setCartLineQuantityMessage,
} from "@/lib/cart-feedback";
import { createGuestId, readGuestId, writeGuestId } from "@/lib/cart-session";
import { addToCart, removeCartLine, setCartLineQuantity } from "@/lib/services/cart";
import {
  addToCartFormInput,
  addToCartInputSchema,
  removeCartLineFormInput,
  removeCartLineInputSchema,
  setCartLineQuantityFormInput,
  setCartLineQuantityInputSchema,
} from "@/lib/validators/cart";

/**
 * Adds a variant to the visitor's guest cart. Takes `{ sku, quantity }` and
 * nothing else: the cart id comes from the cookie, price and stock from the
 * database. The cookie is first written here, on a successful add, so a
 * visitor who only browses gets neither a cookie nor a cart.
 */
export async function addToCartAction(input: unknown): Promise<AddToCartActionResult> {
  const parsed = addToCartInputSchema.safeParse(input);
  if (!parsed.success) {
    console.warn(JSON.stringify(rejectedAddLogEntry("invalid-input")));
    return { ok: false, message: addToCartMessage("invalid-input") };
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

/**
 * Sets the quantity of a line in the visitor's guest cart. Takes
 * `{ sku, quantity }` and nothing else: the cart id comes only from the
 * cookie, stock from the database. Never creates a cart or a new cookie: a
 * visitor without a cart is refused. Success renews the existing cookie.
 */
export async function setCartLineQuantityAction(input: unknown): Promise<CartLineActionResult> {
  const parsed = setCartLineQuantityInputSchema.safeParse(input);
  if (!parsed.success) {
    console.warn(JSON.stringify(rejectedUpdateLogEntry("invalid-input")));
    return { ok: false, message: setCartLineQuantityMessage("invalid-input") };
  }

  try {
    const guestId = await readGuestId();
    if (guestId === null) {
      console.warn(JSON.stringify(rejectedUpdateLogEntry("not-in-cart")));
      return { ok: false, message: setCartLineQuantityMessage("not-in-cart") };
    }

    const result = await setCartLineQuantity({ guestId }, parsed.data);
    if (!result.ok) {
      // The SKU is free text from the client until the catalog knows it. Only
      // the stock refusals come after it was found there, so only those log it.
      const knownSku =
        result.reason === "out-of-stock" ||
        result.reason === "insufficient-stock" ||
        result.reason === "line-limit-reached"
          ? parsed.data.sku
          : undefined;
      console.warn(JSON.stringify(rejectedUpdateLogEntry(result.reason, knownSku)));
      return { ok: false, message: setCartLineQuantityMessage(result.reason) };
    }

    // Renew the existing cookie (never a new id) so it lives as long as the cart, whose expiry the write just moved.
    await writeGuestId(guestId);
    // The cart is per-visitor and never cached; rerender the cart page and the header count.
    refresh();
    return { ok: true, itemCount: result.itemCount };
  } catch (error) {
    console.error(JSON.stringify(failedUpdateLogEntry(error)));
    return { ok: false, message: CART_UPDATE_ERROR_MESSAGE };
  }
}

/**
 * The cart page's quantity form, for `useActionState`. Only the form's `sku`
 * and `quantity` fields are read; the previous state is ignored, since it
 * comes back from the browser like any other input.
 */
export async function setCartLineQuantityFormAction(
  _previous: CartLineFormState,
  formData: FormData,
): Promise<CartLineActionResult> {
  return setCartLineQuantityAction(setCartLineQuantityFormInput(formData));
}

/**
 * Removes a line from the visitor's guest cart. Takes `{ sku }` and nothing
 * else: the cart id comes only from the cookie. Never creates a cart or a new
 * cookie: a visitor without a cart is refused. Success renews the existing cookie.
 */
export async function removeCartLineAction(input: unknown): Promise<CartLineActionResult> {
  const parsed = removeCartLineInputSchema.safeParse(input);
  if (!parsed.success) {
    console.warn(JSON.stringify(rejectedRemoveLogEntry("invalid-input")));
    return { ok: false, message: removeCartLineMessage("invalid-input") };
  }

  try {
    const guestId = await readGuestId();
    if (guestId === null) {
      console.warn(JSON.stringify(rejectedRemoveLogEntry("not-in-cart")));
      return { ok: false, message: removeCartLineMessage("not-in-cart") };
    }

    const result = await removeCartLine({ guestId }, parsed.data);
    if (!result.ok) {
      console.warn(JSON.stringify(rejectedRemoveLogEntry(result.reason)));
      return { ok: false, message: removeCartLineMessage(result.reason) };
    }

    // Renew the existing cookie (never a new id) so it lives as long as the cart, whose expiry the write just moved.
    await writeGuestId(guestId);
    // The cart is per-visitor and never cached; rerender the cart page and the header count.
    refresh();
    return { ok: true, itemCount: result.itemCount };
  } catch (error) {
    console.error(JSON.stringify(failedRemoveLogEntry(error)));
    return { ok: false, message: CART_REMOVE_ERROR_MESSAGE };
  }
}

/**
 * The cart page's "Kaldır" form, for `useActionState`. Only the form's `sku`
 * field is read; the previous state is ignored, since it comes back from the
 * browser like any other input.
 */
export async function removeCartLineFormAction(
  _previous: CartLineFormState,
  formData: FormData,
): Promise<CartLineActionResult> {
  return removeCartLineAction(removeCartLineFormInput(formData));
}
