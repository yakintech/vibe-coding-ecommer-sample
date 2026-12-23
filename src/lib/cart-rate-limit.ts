import "server-only";
import { headers } from "next/headers";
import { failedRateLimitLogEntry, rateLimitedAddLogEntry } from "@/lib/cart-feedback";
import { ADD_TO_CART_RATE_LIMIT, CLIENT_IP_HEADER, rateLimitClient } from "@/lib/rate-limit";
import { consumeRateLimit } from "@/lib/services/rate-limit";

/** `failed`: the counter could not be written, and the add must be refused all the same. */
export type AddToCartRateLimitOutcome = "allowed" | "limited" | "failed";

/**
 * Counts this request against the add-to-cart limit (30 per client IP per
 * minute). Reads the request headers, so call it only from a Server Action.
 * Neither reads nor writes the cart or its cookie.
 *
 * Fails closed: when the counter cannot be written, or `RATE_LIMIT_SECRET` is
 * missing, the answer is `failed`, never `allowed`. Refusals are logged
 * without the IP, its key, the secret or the error's message; a rate-limit
 * refusal only the first time in its window.
 */
export async function checkAddToCartRateLimit(): Promise<AddToCartRateLimitOutcome> {
  try {
    const requestHeaders = await headers();
    const client = rateLimitClient(
      requestHeaders.get(CLIENT_IP_HEADER),
      process.env.NODE_ENV === "production",
    );
    const { allowed, firstRefusal } = await consumeRateLimit(ADD_TO_CART_RATE_LIMIT, client);
    if (allowed) return "allowed";
    // One line per client and window, not one per refused request.
    if (firstRefusal) console.warn(JSON.stringify(rateLimitedAddLogEntry(client)));
    return "limited";
  } catch (error) {
    console.error(JSON.stringify(failedRateLimitLogEntry(error)));
    return "failed";
  }
}
