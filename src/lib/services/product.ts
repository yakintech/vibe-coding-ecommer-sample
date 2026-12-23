import "server-only";
import type { PipelineStage } from "mongoose";
import { SIZES_BY_CATEGORY, type Category } from "@/lib/catalog";
import { connectDB } from "@/lib/db/connect";
import { ProductModel } from "@/lib/db/models/product";
import { searchNamePattern } from "@/lib/search-pattern";
import {
  categoryListingSchema,
  productSlugSchema,
  searchQuerySchema,
  type CategoryListing,
  type ProductSort,
} from "@/lib/validators/product";

/** Plain, serializable product shape that is safe to pass to Client Components. */
export type ProductSummary = {
  id: string;
  name: string;
  slug: string;
  category: Category;
  image: string | null;
  /** Lowest price across variants, in kuruş. */
  priceFrom: number;
  inStock: boolean;
};

/** One purchasable variant as the product page needs it. Carries no stock count. */
export type ProductVariantDetail = {
  sku: string;
  color: string;
  size: string;
  /** Effective price in kuruş: the variant's own price, or the product's base price. */
  price: number;
  inStock: boolean;
};

/** Plain, serializable shape for the product detail page. */
export type ProductDetail = {
  id: string;
  name: string;
  slug: string;
  category: Category;
  description: string;
  images: string[];
  /** Lowest variant price in kuruş; the base price when there are no variants. */
  priceFrom: number;
  inStock: boolean;
  /** Grouped by color in first-seen order, sizes in catalog order within a color. */
  variants: ProductVariantDetail[];
};

/** The fields of a stored product that `toProductDetail` reads. */
export type ProductDetailSource = {
  _id: { toString(): string };
  name: string;
  slug: string;
  category: Category;
  description: string;
  images: string[];
  basePrice: number;
  variants: {
    sku: string;
    color: string;
    size: string;
    stock: number;
    price?: number | null;
  }[];
};

export function toProductDetail(product: ProductDetailSource): ProductDetail {
  const sizeOrder: readonly string[] = SIZES_BY_CATEGORY[product.category];
  const colorOrder = [...new Set(product.variants.map((variant) => variant.color))];

  const variants = product.variants
    .map((variant) => ({
      sku: variant.sku,
      color: variant.color,
      size: variant.size,
      price: variant.price ?? product.basePrice,
      inStock: variant.stock > 0,
    }))
    .sort(
      (a, b) =>
        colorOrder.indexOf(a.color) - colorOrder.indexOf(b.color) ||
        sizeOrder.indexOf(a.size) - sizeOrder.indexOf(b.size),
    );

  return {
    id: product._id.toString(),
    name: product.name,
    slug: product.slug,
    category: product.category,
    description: product.description,
    images: [...product.images],
    priceFrom:
      variants.length > 0
        ? Math.min(...variants.map((variant) => variant.price))
        : product.basePrice,
    inStock: variants.some((variant) => variant.inStock),
    variants,
  };
}

export async function listActiveProducts(
  filter: { category?: Category } = {},
): Promise<ProductSummary[]> {
  await connectDB();

  const products = await ProductModel.find({ isActive: true, ...filter })
    .sort({ createdAt: -1 })
    .lean();

  return products.map((product) => ({
    id: product._id.toString(),
    name: product.name,
    slug: product.slug,
    category: product.category,
    image: product.images[0] ?? null,
    priceFrom: Math.min(
      product.basePrice,
      ...product.variants.map((variant) => variant.price ?? product.basePrice),
    ),
    inStock: product.variants.some((variant) => variant.stock > 0),
  }));
}

/** Most products a category listing returns; there is no paging yet. */
export const CATEGORY_LISTING_LIMIT = 60;

/** The fields of a stored product that `toProductSummary` reads. */
export type ProductSummarySource = {
  _id: { toString(): string };
  name: string;
  slug: string;
  category: Category;
  images: string[];
  basePrice: number;
  variants: { stock: number; price?: number | null }[];
};

/**
 * Card shape of a stored product. `priceFrom` is the lowest effective variant
 * price (a variant without its own price costs `basePrice`), or `basePrice`
 * when the product has no variants: the same rule as the product page and as
 * `PRICE_FROM` in the category listing pipeline.
 */
export function toProductSummary(product: ProductSummarySource): ProductSummary {
  const prices = product.variants.map((variant) => variant.price ?? product.basePrice);
  return {
    id: product._id.toString(),
    name: product.name,
    slug: product.slug,
    category: product.category,
    image: product.images[0] ?? null,
    priceFrom: prices.length > 0 ? Math.min(...prices) : product.basePrice,
    inStock: product.variants.some((variant) => variant.stock > 0),
  };
}

// Mirrors `toProductSummary`'s priceFrom so the database sorts by the price the
// card shows, before the limit is applied. Like `toProductSummary`, it relies on
// the schema defaulting `variants` and `images` to empty arrays.
const PRICE_FROM = {
  $cond: {
    if: { $gt: [{ $size: "$variants" }, 0] },
    then: {
      $min: {
        $map: {
          input: "$variants",
          as: "variant",
          in: { $ifNull: ["$$variant.price", "$basePrice"] },
        },
      },
    },
    else: "$basePrice",
  },
};

// Ties fall back to newest first, then _id, so the order is stable.
const SORT_STAGES: Record<ProductSort, Record<string, 1 | -1>> = {
  newest: { createdAt: -1, _id: -1 },
  "price-asc": { priceFrom: 1, createdAt: -1, _id: -1 },
  "price-desc": { priceFrom: -1, createdAt: -1, _id: -1 },
};

/** Only the fields `toProductSummary` reads, and only the first image. */
const SUMMARY_PROJECTION = {
  name: 1,
  slug: 1,
  category: 1,
  images: { $slice: ["$images", 1] },
  basePrice: 1,
  "variants.price": 1,
  "variants.stock": 1,
};

/**
 * Aggregation for a category listing. Takes an already parsed listing, so the
 * filter holds only allow-listed strings and `true`.
 */
export function categoryListingPipeline(listing: CategoryListing): PipelineStage[] {
  return [
    { $match: { category: listing.category, isActive: true } },
    { $addFields: { priceFrom: PRICE_FROM } },
    { $sort: SORT_STAGES[listing.sort] },
    { $limit: CATEGORY_LISTING_LIMIT },
    { $project: SUMMARY_PROJECTION },
  ];
}

/**
 * Active products of one category, sorted, at most `CATEGORY_LISTING_LIMIT`.
 * Both arguments are checked against their allow lists; anything else (an
 * unknown category or sort, an operator object) returns an empty list without
 * touching the database.
 */
export async function listActiveProductsByCategory(
  category: Category,
  sort: ProductSort = "newest",
): Promise<ProductSummary[]> {
  const parsed = categoryListingSchema.safeParse({ category, sort });
  if (!parsed.success) return [];

  await connectDB();

  const products = await ProductModel.aggregate<ProductSummarySource>(
    categoryListingPipeline(parsed.data),
  );

  return products.map(toProductSummary);
}

/** Most products a search returns; there is no paging yet. */
export const SEARCH_RESULT_LIMIT = 24;

/**
 * Aggregation for a product search. Takes text already parsed by
 * `searchQuerySchema`; it is matched literally (escaped) and case-insensitively
 * anywhere in the name of active products, newest first.
 */
export function searchProductsPipeline(query: string): PipelineStage[] {
  return [
    {
      $match: {
        isActive: true,
        name: { $regex: searchNamePattern(query), $options: "i" },
      },
    },
    { $sort: { createdAt: -1, _id: -1 } },
    { $limit: SEARCH_RESULT_LIMIT },
    { $project: SUMMARY_PROJECTION },
  ];
}

/**
 * Active products whose name contains `query`, newest first, at most
 * `SEARCH_RESULT_LIMIT`. The text is parsed again here: anything that is not a
 * plain 2–50 character string returns an empty list without touching the
 * database. The search text is never logged and must not become a cache key.
 */
export async function searchActiveProducts(query: string): Promise<ProductSummary[]> {
  const parsed = searchQuerySchema.safeParse(query);
  if (!parsed.success) return [];

  await connectDB();

  const products = await ProductModel.aggregate<ProductSummarySource>(
    searchProductsPipeline(parsed.data),
  );

  return products.map(toProductSummary);
}

/**
 * Returns the active product with this slug, or `null` when the slug is
 * malformed, unknown, or belongs to an inactive product. Callers cannot tell
 * these cases apart, so an inactive product is indistinguishable from a missing one.
 */
export async function getActiveProductBySlug(slug: string): Promise<ProductDetail | null> {
  const parsed = productSlugSchema.safeParse(slug);
  if (!parsed.success) return null;

  await connectDB();

  const product = await ProductModel.findOne({ slug: parsed.data, isActive: true }).lean();

  return product ? toProductDetail(product) : null;
}
