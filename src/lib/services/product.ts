import type { Category } from "@/lib/catalog";
import { connectDB } from "@/lib/db/connect";
import { ProductModel } from "@/lib/db/models/product";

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
