import { z } from "zod";
import { CATEGORIES, CATEGORY_LABELS, type Category } from "@/lib/catalog";
import type { ProductSort } from "@/lib/validators/product";

/** The address word of each category: `/kategori/tisort`, `/kategori/corap`. */
export const CATEGORY_SLUGS = {
  tshirt: "tisort",
  socks: "corap",
} as const satisfies Record<Category, string>;

export type CategorySlug = (typeof CATEGORY_SLUGS)[Category];

/**
 * The category a URL slug stands for, or `null` for anything else (unknown
 * words, a different case, `__proto__`, a non-string).
 */
export function categoryFromSlug(slug: unknown): Category | null {
  return CATEGORIES.find((category) => CATEGORY_SLUGS[category] === slug) ?? null;
}

export function categoryHref(category: Category): string {
  return `/kategori/${CATEGORY_SLUGS[category]}`;
}

export type CategoryLink = {
  category: Category;
  slug: CategorySlug;
  label: string;
  href: string;
};

/** Category links for the top menu, in catalog order. */
export const CATEGORY_LINKS: readonly CategoryLink[] = CATEGORIES.map((category) => ({
  category,
  slug: CATEGORY_SLUGS[category],
  label: CATEGORY_LABELS[category],
  href: categoryHref(category),
}));

/** Name of the search parameter that carries the sort choice. */
export const SORT_PARAM = "sirala";

/** Sort values as they appear in the URL. The first one is the default. */
export const CATEGORY_SORT_VALUES = ["yeni", "fiyat-artan", "fiyat-azalan"] as const;
export type CategorySortValue = (typeof CATEGORY_SORT_VALUES)[number];

export const DEFAULT_CATEGORY_SORT: CategorySortValue = "yeni";

const categorySortSchema = z.enum(CATEGORY_SORT_VALUES);

const SORT_FOR_VALUE: Record<CategorySortValue, ProductSort> = {
  yeni: "newest",
  "fiyat-artan": "price-asc",
  "fiyat-azalan": "price-desc",
};

/** Choices for the sort control, in display order. */
export const CATEGORY_SORT_OPTIONS: readonly { value: CategorySortValue; label: string }[] = [
  { value: "yeni", label: "En yeni" },
  { value: "fiyat-artan", label: "Fiyat: Düşükten yükseğe" },
  { value: "fiyat-azalan", label: "Fiyat: Yüksekten düşüğe" },
];

/**
 * The sort a `sirala` search parameter asks for. Only a single value from the
 * allow list counts; a missing, repeated (array), unknown or otherwise odd
 * value gives the default, so it never reaches the query.
 */
export function parseCategorySort(value: unknown): CategorySortValue {
  const parsed = categorySortSchema.safeParse(value);
  return parsed.success ? parsed.data : DEFAULT_CATEGORY_SORT;
}

/** The service's sort for a URL sort value. */
export function toProductSort(value: CategorySortValue): ProductSort {
  return SORT_FOR_VALUE[value];
}

/**
 * Address of a category page sorted a given way. The default sort leaves the
 * parameter out, so there is a single address for the default listing.
 */
export function categorySortHref(category: Category, sort: CategorySortValue): string {
  const base = categoryHref(category);
  if (sort === DEFAULT_CATEGORY_SORT) return base;
  const params = new URLSearchParams({ [SORT_PARAM]: sort });
  return `${base}?${params.toString()}`;
}
