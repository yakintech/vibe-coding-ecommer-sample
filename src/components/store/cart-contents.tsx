import Link from "next/link";
import { Alert } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { buttonClass } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
import { Price } from "@/components/ui/price";
import { Skeleton } from "@/components/ui/skeleton";
import { CartLineControls } from "@/components/store/cart-line-controls";
import {
  canChangeCartLineQuantity,
  cartIssuesNotice,
  cartItemCountText,
  cartLineBadge,
  cartLineControlLabels,
  cartLineHref,
  cartLineQuantityDefault,
  cartLineQuantityOptions,
  cartLineTitle,
  cartLineVariantText,
  freeShippingRemainingText,
  ORDER_TOTAL_LABEL,
  SHIPPING_LABEL,
  shippingText,
  SUBTOTAL_LABEL,
} from "@/lib/cart-page";
import type { CartViewLine } from "@/lib/cart-view";
import { readVisitorCart } from "@/lib/visitor-cart";

const layoutClass = "grid gap-8 lg:grid-cols-3 lg:items-start";

/**
 * The visitor's cart. Reads the guest cookie at request time, so it must sit
 * inside `<Suspense>`. A failed read throws to the route's error boundary.
 */
export async function CartContents() {
  const cart = await readVisitorCart();

  if (cart.lines.length === 0) {
    return (
      <EmptyState
        title="Sepetiniz boş"
        description="Beğendiğiniz ürünleri sepete ekleyin, burada görünsün."
        action={
          <Link href="/" className={buttonClass()}>
            Alışverişe dön
          </Link>
        }
      />
    );
  }

  const notice = cartIssuesNotice(cart);
  const freeShipping = shippingText(cart);
  const freeShippingRemaining = freeShippingRemainingText(cart);

  return (
    <div className={layoutClass}>
      <section aria-labelledby="cart-lines-title" className="lg:col-span-2">
        <h2 id="cart-lines-title" className="sr-only">
          Sepetteki ürünler
        </h2>
        <ul className="divide-y divide-border border-y border-border">
          {cart.lines.map((line) => (
            <li key={line.sku}>
              <CartLine line={line} />
            </li>
          ))}
        </ul>
      </section>
      <section aria-labelledby="cart-summary-title" className="rounded-lg border border-border p-6">
        <h2 id="cart-summary-title" className="text-lg font-semibold tracking-tight">
          Sipariş özeti
        </h2>
        <dl className="mt-4 space-y-3 text-sm leading-6">
          <div className="flex justify-between gap-4">
            <dt className="text-muted">Ürün sayısı</dt>
            <dd className="tabular-nums">{cartItemCountText(cart.itemCount)}</dd>
          </div>
          <div className="flex items-baseline justify-between gap-4">
            <dt className="text-muted">{SUBTOTAL_LABEL}</dt>
            <dd>
              <Price amount={cart.subtotal} />
            </dd>
          </div>
          <div className="flex items-baseline justify-between gap-4">
            <dt className="text-muted">{SHIPPING_LABEL}</dt>
            <dd>{freeShipping ?? <Price amount={cart.shipping} />}</dd>
          </div>
          <div className="flex items-baseline justify-between gap-4 border-t border-border pt-3">
            <dt className="font-semibold">{ORDER_TOTAL_LABEL}</dt>
            <dd>
              <Price amount={cart.total} size="lg" />
            </dd>
          </div>
        </dl>
        {freeShippingRemaining !== null ? (
          <p className="mt-3 text-sm leading-6 text-muted">{freeShippingRemaining}</p>
        ) : null}
        {notice !== null ? (
          <Alert tone="warning" className="mt-4">
            {notice}
          </Alert>
        ) : null}
      </section>
    </div>
  );
}

function CartLine({ line }: { line: CartViewLine }) {
  const title = cartLineTitle(line);
  const href = cartLineHref(line);
  const variantText = cartLineVariantText(line);
  const badge = cartLineBadge(line.status);
  const quantityEditable = canChangeCartLineQuantity(line.status);

  return (
    <article className="flex gap-4 py-6">
      {/* Image storage is not chosen yet, so the image is a placeholder. */}
      <div aria-hidden className="size-20 shrink-0 rounded-lg bg-surface sm:size-24" />
      <div className="min-w-0 flex-1">
        <h3 className="text-sm font-medium leading-6">
          {href !== null ? (
            <Link
              href={href}
              className="rounded-md hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
            >
              {title}
            </Link>
          ) : (
            <span className={line.name === null ? "text-muted" : undefined}>{title}</span>
          )}
        </h3>
        {variantText !== null ? <p className="text-sm text-muted">{variantText}</p> : null}
        {badge !== null ? (
          <Badge tone={badge.tone} className="mt-2">
            {badge.label}
          </Badge>
        ) : null}
        <dl className="mt-3 grid grid-cols-2 gap-x-4 gap-y-1 text-sm leading-6 sm:grid-cols-3">
          {/* An editable quantity is shown in its picker below instead. */}
          {!quantityEditable ? (
            <div>
              <dt className="text-muted">Adet</dt>
              <dd className="tabular-nums">{line.quantity}</dd>
            </div>
          ) : null}
          {line.unitPrice !== null ? (
            <div>
              <dt className="text-muted">Birim fiyat</dt>
              <dd>
                <Price amount={line.unitPrice} size="sm" />
              </dd>
            </div>
          ) : null}
          {line.lineTotal !== null ? (
            <div className="sm:text-right">
              <dt className="text-muted">Toplam</dt>
              <dd>
                <Price amount={line.lineTotal} />
              </dd>
            </div>
          ) : null}
        </dl>
        <CartLineControls
          sku={line.sku}
          quantity={quantityEditable ? cartLineQuantityDefault(line.quantity) : null}
          quantityOptions={cartLineQuantityOptions()}
          labels={cartLineControlLabels(line)}
        />
      </div>
    </article>
  );
}

/** Same footprint as two cart lines and the summary, so the page does not shift when the cart arrives. */
export function CartContentsSkeleton() {
  return (
    <div className={layoutClass} aria-hidden>
      <ul className="divide-y divide-border border-y border-border lg:col-span-2">
        {Array.from({ length: 2 }, (_, index) => (
          <li key={index} className="flex gap-4 py-6">
            <Skeleton className="size-20 shrink-0 rounded-lg sm:size-24" />
            <div className="min-w-0 flex-1">
              <div className="flex h-6 items-center">
                <Skeleton className="h-4 w-2/3 rounded-md" />
              </div>
              <div className="flex h-6 items-center">
                <Skeleton className="h-4 w-1/3 rounded-md" />
              </div>
              <Skeleton className="mt-3 h-12 w-full max-w-sm rounded-md" />
              {/* The quantity picker ("Adet" label above an h-11 control) and "Kaldır". */}
              <Skeleton className="mt-3 h-17 w-full rounded-md" />
            </div>
          </li>
        ))}
      </ul>
      <div className="rounded-lg border border-border p-6">
        <Skeleton className="h-7 w-32 rounded-md" />
        {/* Item count, subtotal and shipping rows, the total row, then the free-shipping note. */}
        <Skeleton className="mt-4 h-6 w-full rounded-md" />
        <Skeleton className="mt-3 h-6 w-full rounded-md" />
        <Skeleton className="mt-3 h-6 w-full rounded-md" />
        <div className="mt-3 border-t border-border pt-3">
          <Skeleton className="h-8 w-full rounded-md" />
        </div>
        <Skeleton className="mt-3 h-6 w-2/3 rounded-md" />
      </div>
    </div>
  );
}
