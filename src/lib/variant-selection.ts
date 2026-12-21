import type { ProductVariantDetail } from "@/lib/services/product";

/** What the customer has picked on the product page. `sku` is the chosen size of `color`. */
export type VariantSelection = {
  color: string | null;
  sku: string | null;
};

/** Everything the variant picker draws for a given selection. */
export type VariantSelectionView = {
  /** Each color once, in first-seen order. */
  colors: string[];
  /** The variants of the selected color. */
  sizes: ProductVariantDetail[];
  selected: ProductVariantDetail | null;
  /** Price to show, in kuruş: the selected variant's, or the lowest one until a size is chosen. */
  price: number;
  /** True when `price` is only the lowest of several different prices. */
  isStartingPrice: boolean;
  stock: "unknown" | "in-stock" | "sold-out";
};

/** Starts on the first color that can actually be bought, with no size chosen. */
export function initialSelection(variants: ProductVariantDetail[]): VariantSelection {
  const first = variants.find((variant) => variant.inStock) ?? variants[0];
  return { color: first?.color ?? null, sku: null };
}

/** Switches color, keeping the chosen size when the new color also comes in it. */
export function selectColor(
  variants: ProductVariantDetail[],
  selection: VariantSelection,
  color: string,
): VariantSelection {
  if (!variants.some((variant) => variant.color === color)) return selection;

  const current = variants.find((variant) => variant.sku === selection.sku);
  const sameSize = variants.find(
    (variant) => variant.color === color && variant.size === current?.size,
  );
  return { color, sku: sameSize?.sku ?? null };
}

/** Chooses a size by SKU. A SKU outside the selected color is ignored. */
export function selectSize(
  variants: ProductVariantDetail[],
  selection: VariantSelection,
  sku: string,
): VariantSelection {
  const belongs = variants.some(
    (variant) => variant.sku === sku && variant.color === selection.color,
  );
  return belongs ? { ...selection, sku } : selection;
}

export function describeSelection(
  variants: ProductVariantDetail[],
  priceFrom: number,
  selection: VariantSelection,
): VariantSelectionView {
  const sizes = variants.filter((variant) => variant.color === selection.color);
  const selected = sizes.find((variant) => variant.sku === selection.sku) ?? null;

  let stock: VariantSelectionView["stock"] = "unknown";
  if (variants.length === 0) stock = "sold-out";
  else if (selected) stock = selected.inStock ? "in-stock" : "sold-out";

  return {
    colors: [...new Set(variants.map((variant) => variant.color))],
    sizes,
    selected,
    price: selected?.price ?? priceFrom,
    isStartingPrice: !selected && variants.some((variant) => variant.price !== priceFrom),
    stock,
  };
}
