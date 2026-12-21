import { cache, Suspense } from "react";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { connection } from "next/server";
import { ProductDetail, ProductDetailSkeleton } from "@/components/store/product-detail";
import { getActiveProductBySlug } from "@/lib/services/product";

type Props = PageProps<"/urun/[slug]">;

// Shared by generateMetadata and the page, so one request runs one query.
const getProduct = cache(async (slug: string) => {
  // Read at request time, so `next build` does not need a database.
  await connection();
  return getActiveProductBySlug(slug);
});

const META_DESCRIPTION_MAX = 160;

function toMetaDescription(description: string): string | undefined {
  const text = description.replace(/\s+/g, " ").trim();
  if (!text) return undefined;
  return text.length > META_DESCRIPTION_MAX
    ? `${text.slice(0, META_DESCRIPTION_MAX - 1).trimEnd()}…`
    : text;
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { slug } = await params;
  const product = await getProduct(slug);

  if (!product) return { title: "Ürün bulunamadı" };

  return {
    title: product.name,
    description: toMetaDescription(product.description),
  };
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
