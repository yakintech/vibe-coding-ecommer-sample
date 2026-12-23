import { Suspense } from "react";
import type { Metadata } from "next";
import { CartContents, CartContentsSkeleton } from "@/components/store/cart-contents";

// The cart is per visitor; keep it out of search engine indexes.
export const metadata: Metadata = {
  title: "Sepetim",
  robots: { index: false, follow: false },
};

export default function CartPage() {
  return (
    <>
      <h1 className="text-2xl font-semibold tracking-tight">Sepetim</h1>
      <div className="mt-6">
        {/* Read per request from the guest cookie; the title is in the static shell. */}
        <Suspense fallback={<CartContentsSkeleton />}>
          <CartContents />
        </Suspense>
      </div>
    </>
  );
}
