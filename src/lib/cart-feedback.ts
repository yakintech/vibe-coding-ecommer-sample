import { MAX_CART_LINES, MAX_QUANTITY_PER_LINE } from "@/lib/cart";
import type { RateLimitClient } from "@/lib/rate-limit";
import type { AddToCartResult } from "@/lib/services/cart";

export type AddToCartFailure = Extract<AddToCartResult, { ok: false }>["reason"];

/** Shown when something unexpected fails. Says nothing about the cause. */
export const CART_ERROR_MESSAGE = "Ürün sepete eklenemedi. Lütfen daha sonra tekrar deneyin.";

/** Shown when the visitor has added too often in a short time. Says nothing about the limit. */
export const CART_RATE_LIMITED_MESSAGE =
  "Çok fazla istek gönderildi. Lütfen biraz sonra tekrar deneyin.";

const MESSAGES: Record<AddToCartFailure, string> = {
  "invalid-input": "Geçersiz istek. Lütfen ürünü ve adedi yeniden seçin.",
  "not-found": "Bu ürün artık satışta değil.",
  "out-of-stock": "Bu ürün tükendi.",
  "insufficient-stock": "İstediğiniz adet için yeterli stok yok.",
  "line-limit-reached": `Bir üründen en fazla ${MAX_QUANTITY_PER_LINE} adet ekleyebilirsiniz.`,
  "cart-full": `Sepetinizde en fazla ${MAX_CART_LINES} farklı ürün olabilir.`,
};

/** The customer-facing text for a refused add. Never carries a stock count. */
export function addToCartMessage(reason: AddToCartFailure): string {
  return Object.hasOwn(MESSAGES, reason) ? MESSAGES[reason] : CART_ERROR_MESSAGE;
}

type ErrorSummary = { errorName: string; errorCode?: string | number };

export type CartLogEntry =
  | { event: "cart.add.rejected"; reason: AddToCartFailure; sku?: string }
  | ({ event: "cart.add.failed" } & ErrorSummary)
  | { event: "cart.add.rate_limited"; client: RateLimitClient["kind"] }
  | ({ event: "cart.add.rate_limit_failed" } & ErrorSummary)
  | ({ event: "cart.count.failed" } & ErrorSummary)
  | ({ event: "cart.view.failed" } & ErrorSummary);

/** A refused add. `sku` is given only once it has passed validation. */
export function rejectedAddLogEntry(reason: AddToCartFailure, sku?: string): CartLogEntry {
  return sku === undefined
    ? { event: "cart.add.rejected", reason }
    : { event: "cart.add.rejected", reason, sku };
}

/**
 * An add that threw. Only the error's name and code are kept: a Mongo message
 * can quote the guest cart id (duplicate key) or the connection string.
 */
export function failedAddLogEntry(error: unknown): CartLogEntry {
  return { event: "cart.add.failed", ...summarizeError(error) };
}

/**
 * An add refused by the rate limit. Only the kind of bucket is kept (`ip`,
 * `unknown` or `local`): never the IP, its hash, the guest cart id or the SKU.
 * A rise in `unknown` means the client IP header stopped arriving.
 */
export function rateLimitedAddLogEntry(client: RateLimitClient): CartLogEntry {
  return { event: "cart.add.rate_limited", client: client.kind };
}

/**
 * Counting an add against the rate limit threw, so the add was refused. Same
 * rule as a failed add: only the error's name and code, never its message.
 */
export function failedRateLimitLogEntry(error: unknown): CartLogEntry {
  return { event: "cart.add.rate_limit_failed", ...summarizeError(error) };
}

/**
 * Reading the cart count for the header threw. Same rule as a failed add:
 * only the error's name and code, never its message or the guest cart id.
 */
export function failedCountLogEntry(error: unknown): CartLogEntry {
  return { event: "cart.count.failed", ...summarizeError(error) };
}

/**
 * Reading the cart for the cart page threw. Same rule as a failed add: only
 * the error's name and code, never its message or the guest cart id.
 */
export function failedViewLogEntry(error: unknown): CartLogEntry {
  return { event: "cart.view.failed", ...summarizeError(error) };
}

function summarizeError(error: unknown): ErrorSummary {
  const summary: ErrorSummary = {
    errorName: error instanceof Error ? error.name : "UnknownError",
  };
  if (typeof error === "object" && error !== null && "code" in error) {
    const { code } = error;
    if (typeof code === "string" || typeof code === "number") summary.errorCode = code;
  }
  return summary;
}
