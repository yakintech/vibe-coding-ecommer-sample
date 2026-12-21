import { CATEGORY_LABELS } from "@/lib/catalog";
import type { ProductDetail as ProductDetailData } from "@/lib/services/product";
import { VariantPicker } from "./variant-picker";

const layoutClass = "grid gap-8 md:grid-cols-2 md:gap-12";

export function ProductDetail({ product }: { product: ProductDetailData }) {
  return (
    <article className={layoutClass}>
      <div className="aspect-square rounded-lg bg-zinc-100" />
      <div>
        <p className="text-sm text-zinc-500">{CATEGORY_LABELS[product.category]}</p>
        <h1 className="mt-1 text-2xl font-semibold tracking-tight">{product.name}</h1>
        <div className="mt-6">
          <VariantPicker variants={product.variants} priceFrom={product.priceFrom} />
        </div>
        {product.description ? (
          <p className="mt-8 whitespace-pre-line text-sm leading-6 text-zinc-700">
            {product.description}
          </p>
        ) : null}
      </div>
    </article>
  );
}

export function ProductDetailSkeleton() {
  return (
    <div className={layoutClass} aria-hidden>
      <div className="aspect-square animate-pulse rounded-lg bg-zinc-100" />
      <div>
        <div className="h-4 w-16 animate-pulse rounded bg-zinc-100" />
        <div className="mt-2 h-8 w-2/3 animate-pulse rounded bg-zinc-100" />
        <div className="mt-6 h-8 w-28 animate-pulse rounded bg-zinc-100" />
        <div className="mt-6 h-24 animate-pulse rounded bg-zinc-100" />
      </div>
    </div>
  );
}
