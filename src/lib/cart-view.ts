import { calculateOrderTotals, type OrderTotals } from "@/lib/pricing";

/**
 * Why a cart line cannot be bought as it stands, or that it can.
 *
 * - `available`: on sale, enough stock for the line's quantity.
 * - `insufficient-stock`: on sale and in stock, but fewer units than the line
 *   holds. Buyable once the quantity is lowered.
 * - `out-of-stock`: on sale, no stock at all.
 * - `unavailable`: no longer sold. The product was deactivated or deleted, or
 *   the variant was removed from it.
 *
 * No status carries a stock count, for the same reason add-to-cart refusals do
 * not: the count would tell anyone the stock of a variant.
 */
export type CartLineStatus = "available" | "insufficient-stock" | "out-of-stock" | "unavailable";

/** What every cart line shows, whatever its status. */
type CartViewLineBase = {
  /** Identifies the line: a cart holds at most one line per SKU. */
  sku: string;
  quantity: number;
  /** `null` only when the product no longer exists. */
  name: string | null;
  /** For a link to the product page; `null` when the product is not on sale, since that page is a 404. */
  slug: string | null;
  /** The product's first image, or `null`. */
  image: string | null;
  /** `null` when the variant no longer exists. */
  color: string | null;
  /** `null` when the variant no longer exists. */
  size: string | null;
};

/**
 * One cart line, priced from the database at read time. Amounts are in kuruş.
 * `lineTotal` is non-null exactly when the line counts toward the subtotal.
 */
export type CartViewLine = CartViewLineBase &
  (
    | { status: "available" | "insufficient-stock"; unitPrice: number; lineTotal: number }
    | { status: "out-of-stock"; unitPrice: number; lineTotal: null }
    | { status: "unavailable"; unitPrice: null; lineTotal: null }
  );

/**
 * The cart page's data. Plain and serializable.
 *
 * The totals come from `calculateOrderTotals` over the lines: `subtotal` is
 * the sum of the non-null `lineTotal`s, and `shipping`, `total` and
 * `freeShippingRemaining` follow the shipping rule in `lib/pricing`. All in kuruş.
 */
export type CartView = OrderTotals & {
  /** In the order they were added. */
  lines: CartViewLine[];
  /** All units in the cart, every line included; the same number as the header badge. */
  itemCount: number;
  /** True when any line is not `available`. */
  hasIssues: boolean;
};

/** A stored cart line as `toCartView` reads it. */
export type CartViewItemSource = {
  productId: { toString(): string };
  sku: string;
  quantity: unknown;
};

/** The fields of a stored product that `toCartView` reads. Only `images[0]` is used. */
export type CartViewProductSource = {
  _id: { toString(): string };
  name: string;
  slug: string;
  images: readonly string[];
  basePrice: number;
  isActive?: boolean | null;
  variants: readonly {
    sku: string;
    color: string;
    size: string;
    stock: number;
    price?: number | null;
  }[];
};

export function emptyCartView(): CartView {
  return { lines: [], ...calculateOrderTotals([]), itemCount: 0, hasIssues: false };
}

function isPositiveWholeNumber(value: unknown): value is number {
  return typeof value === "number" && Number.isSafeInteger(value) && value > 0;
}

/** A price we can charge: a whole, non-negative number of kuruş. */
function isPrice(value: unknown): value is number {
  return typeof value === "number" && Number.isSafeInteger(value) && value >= 0;
}

function toCartViewLine(
  item: CartViewItemSource & { quantity: number },
  product: CartViewProductSource | undefined,
): CartViewLine {
  const variant = product?.variants.find((candidate) => candidate.sku === item.sku);
  const onSale = product !== undefined && product.isActive === true;
  const base: CartViewLineBase = {
    sku: item.sku,
    quantity: item.quantity,
    name: product?.name ?? null,
    slug: onSale ? product.slug : null,
    image: product?.images[0] ?? null,
    color: variant?.color ?? null,
    size: variant?.size ?? null,
  };

  const unitPrice = variant?.price ?? product?.basePrice;
  // A bad price is treated like a missing variant: never sell at a price we cannot trust.
  if (!onSale || !variant || !isPrice(unitPrice)) {
    return { ...base, status: "unavailable", unitPrice: null, lineTotal: null };
  }

  const stock = isPositiveWholeNumber(variant.stock) ? variant.stock : 0;
  if (stock === 0) {
    return { ...base, status: "out-of-stock", unitPrice, lineTotal: null };
  }

  return {
    ...base,
    status: stock < item.quantity ? "insufficient-stock" : "available",
    unitPrice,
    lineTotal: unitPrice * item.quantity,
  };
}

/**
 * Prices a cart from the products its lines point at. Pure: the caller reads
 * the cart and the products, this decides what each line shows.
 *
 * A line counts toward the subtotal when it can be bought:
 * - `available` lines count.
 * - `insufficient-stock` lines count, at the quantity in the cart. The line is
 *   still for sale and the customer fixes it by lowering the quantity; the
 *   subtotal then matches the line totals on screen. Counting only the units
 *   in stock would reveal the stock count. Checkout makes the binding check.
 * - `out-of-stock` and `unavailable` lines do not count: nothing in them can
 *   be bought.
 *
 * Shipping is charged only when some line counts: a cart whose lines are all
 * out of stock or unavailable has nothing to ship.
 *
 * A line whose quantity is not a positive whole number is left out, as
 * `cartItemCount` does, so a bad document cannot produce a negative total.
 */
export function toCartView(
  items: readonly CartViewItemSource[],
  products: readonly CartViewProductSource[],
): CartView {
  const productsById = new Map(products.map((product) => [product._id.toString(), product]));

  const lines = items
    .filter((item): item is CartViewItemSource & { quantity: number } =>
      isPositiveWholeNumber(item.quantity),
    )
    .map((item) => toCartViewLine(item, productsById.get(item.productId.toString())));

  return {
    lines,
    ...calculateOrderTotals(lines),
    itemCount: lines.reduce((sum, line) => sum + line.quantity, 0),
    hasIssues: lines.some((line) => line.status !== "available"),
  };
}
