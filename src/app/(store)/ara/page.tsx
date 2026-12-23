import { Suspense } from "react";
import type { Metadata } from "next";
import { SearchPageBody, SearchPageBodyFallback } from "@/components/store/search-results";

// Generic title, so the search text never reaches the document head; result
// pages are kept out of search engine indexes.
export const metadata: Metadata = {
  title: "Arama",
  robots: { index: false, follow: true },
};

export default function SearchPage({ searchParams }: PageProps<"/ara">) {
  return (
    <>
      <h1 className="text-2xl font-semibold tracking-tight">Arama</h1>
      <div className="mt-6">
        {/* `q` is only known per request; the title is in the static shell. */}
        <Suspense fallback={<SearchPageBodyFallback />}>
          <SearchPageBody searchParams={searchParams} />
        </Suspense>
      </div>
    </>
  );
}
