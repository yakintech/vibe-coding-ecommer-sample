import Link from "next/link";
import { Suspense } from "react";
import { connection } from "next/server";
import { Alert } from "@/components/ui/alert";
import { buttonClass } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
import { parseSearchParam, SEARCH_PARAM, searchInputValue, searchNotice } from "@/lib/search-page";
import { searchActiveProducts } from "@/lib/services/product";
import { ProductCard, ProductCardSkeleton, productCardGridClass } from "./product-card";
import { SearchForm } from "./search-form";

const PAGE_SEARCH_ID = "page-search";
const PAGE_SEARCH_LABEL = "Aranacak ürün";

type SearchPageBodyProps = {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
};

/**
 * The search box filled with the visitor's text, then a notice, a prompt or
 * the results. A search that is too short, too long or invalid runs no query.
 */
export async function SearchPageBody({ searchParams }: SearchPageBodyProps) {
  const state = parseSearchParam((await searchParams)[SEARCH_PARAM]);
  const notice = searchNotice(state);
  const input = searchInputValue(state);

  return (
    <>
      {/* `key` remounts the input so a new search shows its own text. */}
      <SearchForm
        key={input}
        id={PAGE_SEARCH_ID}
        label={PAGE_SEARCH_LABEL}
        showLabel
        defaultValue={input}
        className="max-w-xl"
      />
      <div className="mt-8">
        {state.status === "ok" ? (
          <Suspense fallback={<SearchResultsSkeleton />}>
            <SearchResults query={state.query} />
          </Suspense>
        ) : notice ? (
          <Alert tone="warning">{notice}</Alert>
        ) : (
          <p className="text-sm text-muted">Aradığınız ürünün adını yazıp Ara düğmesine basın.</p>
        )}
      </div>
    </>
  );
}

/** Static-shell stand-in for `SearchPageBody`: the same box, empty. */
export function SearchPageBodyFallback() {
  return <SearchForm id={PAGE_SEARCH_ID} label={PAGE_SEARCH_LABEL} showLabel className="max-w-xl" />;
}

/** Active products whose name contains `query`; `query` must come from an "ok" state. */
async function SearchResults({ query }: { query: string }) {
  // Read at request time and never cached: the search text stays out of cache keys.
  await connection();
  const products = await searchActiveProducts(query);

  if (products.length === 0) {
    return (
      <EmptyState
        title="Aramanızla eşleşen ürün bulunamadı"
        description="Farklı ya da daha kısa bir kelimeyle yeniden aramayı deneyin veya tüm ürünlere göz atın."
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

function SearchResultsSkeleton() {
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
