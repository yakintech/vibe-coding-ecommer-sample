import { cache, Suspense } from "react";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { connection } from "next/server";
import { ProductDetail, ProductDetailSkeleton } from "@/components/store/product-detail";
import { toMetaDescription } from "@/lib/seo";
import { getActiveProductBySlug } from "@/lib/services/product";

type Props = PageProps<"/urun/[slug]">;

// Shared by generateMetadata and the page, so one request runs one query.
const getProduct = cache(async (slug: string) => {
  // Read at request time, so `next build` does not need a database.
  await connection();
  return getActiveProductBySlug(slug);
});

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { slug } = await params;
  const product = await getProduct(slug);

  if (!product) return { title: "Ürün bulunamadı" };

  const description = toMetaDescription(product.description);

  // An `undefined` description would still replace the site-wide one, so leave the key out.
  return description ? { title: product.name, description } : { title: product.name };
}

export default function ProductPage({ params }: Props) {
  return (
    <Suspense fallback={<ProductDetailSkeleton />}>
      <ProductContent params={params} />
    </Suspense>
  );
}

async function ProductContent({ params }: Pick<Props, "params">) {
  const { slug } = await params;
  const product = await getProduct(slug);

  if (!product) notFound();

  return <ProductDetail product={product} />;
}
