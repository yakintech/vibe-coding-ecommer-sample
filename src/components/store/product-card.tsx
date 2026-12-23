import Link from "next/link";
import { Price } from "@/components/ui/price";
import { Skeleton } from "@/components/ui/skeleton";
import type { ProductSummary } from "@/lib/services/product";

/** Product grid columns: 2 on phones, 3 on tablets, 4 on desktops. */
export const productCardGridClass = "grid grid-cols-2 gap-x-4 gap-y-8 md:grid-cols-3 lg:grid-cols-4";

type ProductCardProps = {
  product: Pick<ProductSummary, "name" | "slug" | "priceFrom" | "inStock">;
};

/** One product in a grid. Image storage is not chosen yet, so the image is a placeholder. */
export function ProductCard({ product }: ProductCardProps) {
  return (
    <Link
      href={`/urun/${encodeURIComponent(product.slug)}`}
      className="group block rounded-lg focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
    >
      <div className="aspect-square rounded-lg bg-surface" />
      <h2 className="mt-3 text-sm font-medium leading-6 group-hover:underline">{product.name}</h2>
      <p className="mt-1 h-6 text-sm leading-6">
        {product.inStock ? (
          <Price amount={product.priceFrom} size="sm" />
        ) : (
          <span className="text-muted">Tükendi</span>
        )}
      </p>
    </Link>
  );
}

/** Same footprint as `ProductCard`, so the grid does not shift when products arrive. */
export function ProductCardSkeleton() {
  return (
    <div>
      <Skeleton className="aspect-square rounded-lg" />
      <div className="mt-3 flex h-6 items-center">
        <Skeleton className="h-4 w-2/3 rounded-md" />
      </div>
      <div className="mt-1 flex h-6 items-center">
        <Skeleton className="h-4 w-1/3 rounded-md" />
      </div>
    </div>
  );
}
