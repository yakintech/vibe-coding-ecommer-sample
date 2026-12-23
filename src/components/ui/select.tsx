import type { ComponentProps } from "react";
import { cn } from "@/lib/ui";

export const selectClass =
  "block h-11 w-full cursor-pointer rounded-md border border-border-strong bg-background px-3 text-sm text-foreground " +
  "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring " +
  "disabled:cursor-not-allowed disabled:bg-surface disabled:text-muted " +
  "aria-invalid:border-danger";

/**
 * A bare native `<select>`, same look as `Input`. Give it a visible `<label>`
 * (or an `aria-label` that contains the visible label text).
 */
export function Select({ className, ...props }: ComponentProps<"select">) {
  return <select className={cn(selectClass, className)} {...props} />;
}
