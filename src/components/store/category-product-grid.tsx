import Link from "next/link";
import { connection } from "next/server";
import { buttonClass } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
import type { Category } from "@/lib/catalog";
import { parseCategorySort, SORT_PARAM, toProductSort } from "@/lib/category-page";
import { listActiveProductsByCategory } from "@/lib/services/product";
import { ProductCard, ProductCardSkeleton, productCardGridClass } from "./product-card";

type CategoryProductGridProps = {
  category: Category;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
};

/** Active products of one category, in the order the `sirala` parameter asks for. */
export async function CategoryProductGrid({ category, searchParams }: CategoryProductGridProps) {
  const sort = parseCategorySort((await searchParams)[SORT_PARAM]);
  // Read at request time, so `next build` does not need a database.
  await connection();
  const products = await listActiveProductsByCategory(category, toProductSort(sort));

  if (products.length === 0) {
    return (
      <EmptyState
        title="Bu kategoride henüz ürün yok"
        description="Yeni ürünler eklendiğinde burada görünecek. Bu arada diğer ürünlere göz atabilirsiniz."
        action={
          <Link href="/" className={buttonClass({ variant: "secondary" })}>
            Tüm ürünlere dön
          </Link>
        }
      />
    );
  }

  return (
    <ul className={productCardGridClass}>
      {products.map((product) => (
        <li key={product.id}>
          <ProductCard product={product} />
        </li>
      ))}
    </ul>
  );
}

export function CategoryProductGridSkeleton() {
  return (
    <ul className={productCardGridClass} aria-hidden>
      {Array.from({ length: 8 }, (_, index) => (
        <li key={index}>
          <ProductCardSkeleton />
        </li>
      ))}
    </ul>
  );
}
