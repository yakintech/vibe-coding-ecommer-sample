import type { ReactNode } from "react";
import { cn } from "@/lib/ui";

/** The page's content column: centered, with the site's maximum width and side padding. */
export function Container({ className, children }: { className?: string; children: ReactNode }) {
  return <div className={cn("mx-auto w-full max-w-6xl px-4", className)}>{children}</div>;
}
