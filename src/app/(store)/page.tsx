import { Suspense } from "react";
import { ProductGrid, ProductGridSkeleton } from "@/components/store/product-grid";

export default function HomePage() {
  return (
    <>
      <h1 className="text-2xl font-semibold tracking-tight">Ürünler</h1>
      <div className="mt-6">
        <Suspense fallback={<ProductGridSkeleton />}>
          <ProductGrid />
        </Suspense>
      </div>
    </>
  );
}
