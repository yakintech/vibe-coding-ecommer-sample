import { Suspense } from "react";
import { HomeCarousel } from "@/components/store/home-carousel";
import { ProductGrid, ProductGridSkeleton } from "@/components/store/product-grid";

export default function HomePage() {
  return (
    <>
      <HomeCarousel />
      <h1 className="mt-10 text-2xl font-semibold tracking-tight">Ürünler</h1>
      <div className="mt-6">
        <Suspense fallback={<ProductGridSkeleton />}>
          <ProductGrid />
        </Suspense>
      </div>
    </>
  );
}
