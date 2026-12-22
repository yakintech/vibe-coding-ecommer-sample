import { cn } from "@/lib/ui";

/**
 * A loading placeholder. `className` gives it the size and corner radius of
 * what it stands in for; it has no radius of its own.
 */
export function Skeleton({ className }: { className?: string }) {
  return <div aria-hidden className={cn("animate-pulse bg-surface", className)} />;
}
