import { z } from "zod";
import { CATEGORIES, isValidSize } from "@/lib/catalog";

const kurus = z.number().int().nonnegative();

const SLUG_PATTERN = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

const SLUG_MAX_LENGTH = 120;

/**
 * A slug taken from the URL. Parse it before it reaches a query filter, so only
 * a bounded, plain string can get there.
 */
export const productSlugSchema = z.string().max(SLUG_MAX_LENGTH).regex(SLUG_PATTERN);

/** Shortest search text, in characters, after trimming. */
export const SEARCH_QUERY_MIN_LENGTH = 2;
/** Longest search text, in characters, after trimming. Bounds the regex built from it. */
export const SEARCH_QUERY_MAX_LENGTH = 50;

// Control characters (NUL, newlines, tabs...) never belong in a product name,
// and MongoDB rejects a regex with an embedded NUL byte.
const NO_CONTROL_CHARACTERS = /^\P{Cc}*$/u;

/**
 * Product search text. Only a single plain string passes: arrays (a repeated
 * `?q=`), operator objects like `{ $ne: null }` and numbers are rejected. The
 * text is trimmed and NFC-normalized, then bounded to 2–50 characters.
 */
export const searchQuerySchema = z
  .string()
  .trim()
  .normalize("NFC")
  .min(SEARCH_QUERY_MIN_LENGTH)
  .max(SEARCH_QUERY_MAX_LENGTH)
  .regex(NO_CONTROL_CHARACTERS);

/** Orders a product list can be sorted in. Internal names; the URL uses its own words. */
export const PRODUCT_SORTS = ["newest", "price-asc", "price-desc"] as const;
export type ProductSort = (typeof PRODUCT_SORTS)[number];

/**
 * What a category listing may be asked for. Both values come from an allow
 * list, so only a known plain string can reach the query.
 */
export const categoryListingSchema = z.object({
  category: z.enum(CATEGORIES),
  sort: z.enum(PRODUCT_SORTS),
});

export type CategoryListing = z.infer<typeof categoryListingSchema>;

export const variantInputSchema = z.object({
  sku: z.string().trim().min(1),
  color: z.string().trim().min(1),
  size: z.string().trim().min(1),
  stock: z.number().int().nonnegative(),
  price: kurus.optional(),
});

export const productInputSchema = z
  .object({
    name: z.string().trim().min(1),
    slug: z
      .string()
      .trim()
      .max(SLUG_MAX_LENGTH)
      .regex(SLUG_PATTERN, "Slug may only contain a-z, 0-9 and hyphens"),
    category: z.enum(CATEGORIES),
    description: z.string().default(""),
    images: z.array(z.string()).default([]),
    basePrice: kurus,
    variants: z.array(variantInputSchema).default([]),
    isActive: z.boolean().default(true),
  })
  .superRefine((product, ctx) => {
    const seenSkus = new Set<string>();
    product.variants.forEach((variant, index) => {
      if (!isValidSize(product.category, variant.size)) {
        ctx.addIssue({
          code: "custom",
          path: ["variants", index, "size"],
          message: `"${variant.size}" is not a valid size for ${product.category}`,
        });
      }
      if (seenSkus.has(variant.sku)) {
        ctx.addIssue({
          code: "custom",
          path: ["variants", index, "sku"],
          message: `Duplicate SKU "${variant.sku}"`,
        });
      }
      seenSkus.add(variant.sku);
    });
  });

export type ProductInput = z.infer<typeof productInputSchema>;
