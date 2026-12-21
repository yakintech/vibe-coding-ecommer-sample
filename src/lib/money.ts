const tryFormatter = new Intl.NumberFormat("tr-TR", {
  style: "currency",
  currency: "TRY",
});

/** Formats an integer amount in kuruş for display, e.g. 19990 -> "₺199,90". */
export function formatPrice(kurus: number): string {
  return tryFormatter.format(kurus / 100);
}
