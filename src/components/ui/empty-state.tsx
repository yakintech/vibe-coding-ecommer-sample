import type { ReactNode } from "react";
import { cn } from "@/lib/ui";

type EmptyStateProps = {
  title: string;
  description?: string;
  /** Usually a link styled with `buttonClass`. */
  action?: ReactNode;
  className?: string;
};

/** Shown where a list would be when it has nothing in it: empty cart, no results. */
export function EmptyState({ title, description, action, className }: EmptyStateProps) {
  return (
    <div className={cn("flex flex-col items-center px-4 py-16 text-center", className)}>
      <p className="text-lg font-semibold tracking-tight">{title}</p>
      {description ? <p className="mt-2 max-w-md text-sm text-muted">{description}</p> : null}
      {action ? <div className="mt-6">{action}</div> : null}
    </div>
  );
}
