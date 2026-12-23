import { MAX_CART_LINES, MAX_QUANTITY_PER_LINE } from "@/lib/cart";
import type {
  AddToCartResult,
  RemoveCartLineResult,
  SetCartLineQuantityResult,
} from "@/lib/services/cart";

export type AddToCartFailure = Extract<AddToCartResult, { ok: false }>["reason"];
export type SetCartLineQuantityFailure = Extract<SetCartLineQuantityResult, { ok: false }>["reason"];
export type RemoveCartLineFailure = Extract<RemoveCartLineResult, { ok: false }>["reason"];

/** Shown when something unexpected fails. Says nothing about the cause. */
export const CART_ERROR_MESSAGE = "Ürün sepete eklenemedi. Lütfen daha sonra tekrar deneyin.";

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

/** Shown when changing a line's quantity fails unexpectedly. Says nothing about the cause. */
export const CART_UPDATE_ERROR_MESSAGE =
  "Ürün adedi güncellenemedi. Lütfen daha sonra tekrar deneyin.";

/** Shown when removing a line fails unexpectedly. Says nothing about the cause. */
export const CART_REMOVE_ERROR_MESSAGE =
  "Ürün sepetten çıkarılamadı. Lütfen daha sonra tekrar deneyin.";

const NOT_IN_CART_MESSAGE = "Bu ürün sepetinizde bulunmuyor. Sayfayı yenileyip tekrar deneyin.";

const SET_QUANTITY_MESSAGES: Record<SetCartLineQuantityFailure, string> = {
  "invalid-input": `Geçersiz adet. Lütfen 1 ile ${MAX_QUANTITY_PER_LINE} arasında bir adet seçin.`,
  "not-in-cart": NOT_IN_CART_MESSAGE,
  "not-found": "Bu ürün artık satışta değil. Sepetinizden kaldırabilirsiniz.",
  "out-of-stock": "Bu ürün tükendi. Sepetinizden kaldırabilirsiniz.",
  "insufficient-stock": "İstediğiniz adet için yeterli stok yok.",
  "line-limit-reached": `Bir üründen en fazla ${MAX_QUANTITY_PER_LINE} adet alabilirsiniz.`,
};

/** The customer-facing text for a refused quantity change. Never carries a stock count. */
export function setCartLineQuantityMessage(reason: SetCartLineQuantityFailure): string {
  return Object.hasOwn(SET_QUANTITY_MESSAGES, reason)
    ? SET_QUANTITY_MESSAGES[reason]
    : CART_UPDATE_ERROR_MESSAGE;
}

const REMOVE_MESSAGES: Record<RemoveCartLineFailure, string> = {
  "invalid-input": "Geçersiz istek. Sayfayı yenileyip tekrar deneyin.",
  "not-in-cart": NOT_IN_CART_MESSAGE,
};

/** The customer-facing text for a refused removal. */
export function removeCartLineMessage(reason: RemoveCartLineFailure): string {
  return Object.hasOwn(REMOVE_MESSAGES, reason) ? REMOVE_MESSAGES[reason] : CART_REMOVE_ERROR_MESSAGE;
}

type ErrorSummary = { errorName: string; errorCode?: string | number };

export type CartLogEntry =
  | { event: "cart.add.rejected"; reason: AddToCartFailure; sku?: string }
  | ({ event: "cart.add.failed" } & ErrorSummary)
  | { event: "cart.update.rejected"; reason: SetCartLineQuantityFailure; sku?: string }
  | ({ event: "cart.update.failed" } & ErrorSummary)
  | { event: "cart.remove.rejected"; reason: RemoveCartLineFailure }
  | ({ event: "cart.remove.failed" } & ErrorSummary)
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

/** A refused quantity change. `sku` is given only once it is known to the catalog. */
export function rejectedUpdateLogEntry(
  reason: SetCartLineQuantityFailure,
  sku?: string,
): CartLogEntry {
  return sku === undefined
    ? { event: "cart.update.rejected", reason }
    : { event: "cart.update.rejected", reason, sku };
}

/**
 * A quantity change that threw. Same rule as a failed add: only the error's
 * name and code, never its message or the guest cart id.
 */
export function failedUpdateLogEntry(error: unknown): CartLogEntry {
  return { event: "cart.update.failed", ...summarizeError(error) };
}

/**
 * A refused removal. Never carries the SKU: a refused removal is never checked
 * against the catalog, so the SKU may be any text the client sent.
 */
export function rejectedRemoveLogEntry(reason: RemoveCartLineFailure): CartLogEntry {
  return { event: "cart.remove.rejected", reason };
}

/**
 * A removal that threw. Same rule as a failed add: only the error's name and
 * code, never its message or the guest cart id.
 */
export function failedRemoveLogEntry(error: unknown): CartLogEntry {
  return { event: "cart.remove.failed", ...summarizeError(error) };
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
