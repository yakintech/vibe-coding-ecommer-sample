import { SIZES_BY_CATEGORY, type Category } from "@/lib/catalog";
import { connectDB } from "@/lib/db/connect";
import { ProductModel } from "@/lib/db/models/product";
import { productSlugSchema } from "@/lib/validators/product";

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
