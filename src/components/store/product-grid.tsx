import Link from "next/link";
import { connection } from "next/server";
import { CATEGORY_LABELS } from "@/lib/catalog";
import { formatPrice } from "@/lib/money";
import { listActiveProducts } from "@/lib/services/product";

const gridClass = "grid grid-cols-2 gap-x-4 gap-y-8 md:grid-cols-3 lg:grid-cols-4";

export async function ProductGrid() {
  // Read at request time, so `next build` does not need a database.
  await connection();
  const products = await listActiveProducts();

  if (products.length === 0) {
    return <p className="text-zinc-500">Henüz ürün yok.</p>;
  }

  return (
    <ul className={gridClass}>
      {products.map((product) => (
        <li key={product.id}>
          <Link href={`/urun/${product.slug}`} className="group block">
            <div className="aspect-square rounded-lg bg-zinc-100" />
            <p className="mt-3 text-xs text-zinc-500">{CATEGORY_LABELS[product.category]}</p>
            <h2 className="font-medium group-hover:underline">{product.name}</h2>
            <p className="mt-1 text-sm">
              {product.inStock ? formatPrice(product.priceFrom) : "Tükendi"}
            </p>
          </Link>
        </li>
      ))}
    </ul>
  );
}

export function ProductGridSkeleton() {
  return (
    <ul className={gridClass} aria-hidden>
      {Array.from({ length: 4 }, (_, index) => (
        <li key={index}>
          <div className="aspect-square animate-pulse rounded-lg bg-zinc-100" />
          <div className="mt-3 h-4 w-2/3 animate-pulse rounded bg-zinc-100" />
        </li>
      ))}
    </ul>
  );
}
