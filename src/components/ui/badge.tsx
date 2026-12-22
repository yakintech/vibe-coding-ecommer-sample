import type { ReactNode } from "react";
import { cn } from "@/lib/ui";

export type BadgeTone = "neutral" | "accent" | "success" | "danger" | "warning";

const tones: Record<BadgeTone, string> = {
  neutral: "bg-surface text-foreground",
  accent: "bg-accent-surface text-accent",
  success: "bg-success-surface text-success",
  danger: "bg-danger-surface text-danger",
  warning: "bg-warning-surface text-warning",
};

type BadgeProps = { tone?: BadgeTone; className?: string; children: ReactNode };

/** A short status label: "Yeni", "Tükendi", "Son 3 ürün". */
export function Badge({ tone = "neutral", className, children }: BadgeProps) {
  return (
    <span
      className={cn(
        "inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-medium",
        tones[tone],
        className,
      )}
    >
      {children}
    </span>
  );
}
