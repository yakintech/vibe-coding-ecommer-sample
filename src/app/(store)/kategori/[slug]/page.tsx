import { Suspense } from "react";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import {
  CategoryProductGrid,
  CategoryProductGridSkeleton,
} from "@/components/store/category-product-grid";
import { CategorySort, CategorySortFallback } from "@/components/store/category-sort";
import { CATEGORY_LABELS } from "@/lib/catalog";
import { CATEGORY_LINKS, categoryFromSlug } from "@/lib/category-page";

type Props = PageProps<"/kategori/[slug]">;

// Both categories are known at build time, so their title and sort links are
// in the static shell; only the products are read per request.
export function generateStaticParams() {
  return CATEGORY_LINKS.map((link) => ({ slug: link.slug }));
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const category = categoryFromSlug((await params).slug);
  return { title: category ? CATEGORY_LABELS[category] : "Kategori bulunamadı" };
}

export default async function CategoryPage({ params, searchParams }: Props) {
  // Awaited outside Suspense so an unknown slug is rejected before the page streams.
  const category = categoryFromSlug((await params).slug);
  if (!category) notFound();

  return (
    <>
      <h1 className="text-2xl font-semibold tracking-tight">{CATEGORY_LABELS[category]}</h1>
      <div className="mt-6">
        <Suspense fallback={<CategorySortFallback category={category} />}>
          <CategorySort category={category} searchParams={searchParams} />
        </Suspense>
      </div>
      <div className="mt-8">
        <Suspense fallback={<CategoryProductGridSkeleton />}>
          <CategoryProductGrid category={category} searchParams={searchParams} />
        </Suspense>
      </div>
    </>
  );
}
