import "server-only";
import { connection } from "next/server";
import { failedViewLogEntry } from "@/lib/cart-feedback";
import { readGuestId } from "@/lib/cart-session";
import { emptyCartView, type CartView } from "@/lib/cart-view";
import { getCartView } from "@/lib/services/cart";

/**
 * The current visitor's cart, for the cart page. Reads the guest cookie, so it
 * runs at request time: call it from a component inside `<Suspense>`, never
 * inside `"use cache"`. A visitor without a usable cookie gets an empty cart;
 * nothing is created and no cookie is written.
 *
 * A failed read is not shown as an empty cart. It is logged without the
 * error's message (a Mongo message can quote the guest id or the connection
 * string) and rethrown as a plain error, so the route's error boundary shows.
 */
export async function readVisitorCart(): Promise<CartView> {
  // Outside the try: during prerendering this is where rendering stops, and
  // that must not be mistaken for a failed read.
  await connection();
  const guestId = await readGuestId();
  if (guestId === null) return emptyCartView();

  try {
    return await getCartView({ guestId });
  } catch (error) {
    console.error(JSON.stringify(failedViewLogEntry(error)));
    throw new Error("Could not read the cart");
  }
}
