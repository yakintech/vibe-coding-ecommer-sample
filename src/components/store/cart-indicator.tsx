import Link from "next/link";
import { buttonClass } from "@/components/ui/button";
import { failedCountLogEntry } from "@/lib/cart-feedback";
import { CART_INDICATOR_TEXT, describeCartIndicator } from "@/lib/cart-indicator";
import { CART_PATH } from "@/lib/cart-page";
import { readGuestId } from "@/lib/cart-session";
import { getCartItemCount } from "@/lib/services/cart";

/**
 * The header's cart count. Reads the visitor's cookie, so it renders at
 * request time and must sit inside `<Suspense>`; the rest of the header stays
 * in the static shell. Never writes the cookie and never creates a cart. Only
 * the count leaves the server.
 */
export async function CartIndicator() {
  // Outside the try: during prerendering this is where rendering stops, and
  // that must not be mistaken for a failed read.
  const guestId = await readGuestId();
  if (guestId === null) return <CartIndicatorView count={0} />;

  let count: number | null;
  try {
    count = await getCartItemCount({ guestId });
  } catch (error) {
    // The header and the page keep working; the indicator just shows no count.
    console.error(JSON.stringify(failedCountLogEntry(error)));
    count = null;
  }
  return <CartIndicatorView count={count} />;
}

/** Shown while the count loads. Same size as the loaded indicator, so nothing shifts. */
export function CartIndicatorFallback() {
  return <CartIndicatorView count={null} />;
}

function CartIndicatorView({ count }: { count: number | null }) {
  const { badge, label } = describeCartIndicator(count);
  return (
    <Link href={CART_PATH} className={buttonClass({ variant: "ghost" })}>
      <span className="sr-only">{label}</span>
      <svg
        aria-hidden
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth={1.5}
        strokeLinecap="round"
        strokeLinejoin="round"
        className="size-5"
      >
        <path d="M6 7h12l-1 13H7L6 7Z" />
        <path d="M9 7V6a3 3 0 0 1 6 0v1" />
      </svg>
      <span aria-hidden>{CART_INDICATOR_TEXT}</span>
      {badge !== null && (
        <span
          aria-hidden
          className="min-w-6 rounded-full bg-primary px-1.5 py-0.5 text-center text-xs font-medium text-on-primary tabular-nums"
        >
          {badge}
        </span>
      )}
    </Link>
  );
}
