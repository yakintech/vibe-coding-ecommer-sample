export const CATEGORIES = ["tshirt", "socks"] as const;
export type Category = (typeof CATEGORIES)[number];

export const CATEGORY_LABELS: Record<Category, string> = {
  tshirt: "Tişört",
  socks: "Çorap",
};

// Sizes differ per category: letter sizes for t-shirts, shoe-size ranges for socks.
export const SIZES_BY_CATEGORY = {
  tshirt: ["XS", "S", "M", "L", "XL", "XXL"],
  socks: ["36-40", "41-45"],
} as const satisfies Record<Category, readonly string[]>;

export function isValidSize(category: Category, size: string): boolean {
  return (SIZES_BY_CATEGORY[category] as readonly string[]).includes(size);
}
