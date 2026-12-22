import { formatPrice } from "@/lib/money";
import { cn } from "@/lib/ui";

export type PriceSize = "sm" | "md" | "lg";

const sizes: Record<PriceSize, string> = {
  sm: "text-sm",
  md: "text-base font-medium",
  lg: "text-2xl font-semibold",
};

type PriceProps = {
  /** Amount in kuruş, as stored. */
  amount: number;
  size?: PriceSize;
  className?: string;
};

export function Price({ amount, size = "md", className }: PriceProps) {
  return <span className={cn("tabular-nums", sizes[size], className)}>{formatPrice(amount)}</span>;
}
