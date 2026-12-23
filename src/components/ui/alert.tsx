import type { ReactNode } from "react";
import { cn } from "@/lib/ui";

export type AlertTone = "info" | "success" | "danger" | "warning";

const tones: Record<AlertTone, string> = {
  info: "border-border bg-surface text-foreground",
  success: "border-success/30 bg-success-surface text-success",
  danger: "border-danger/30 bg-danger-surface text-danger",
  warning: "border-warning/30 bg-warning-surface text-warning",
};

type AlertProps = {
  tone?: AlertTone;
  title?: string;
  className?: string;
  /**
   * `false` drops the live role, for a message placed inside an
   * always-rendered `role="status"` element that does the announcing.
   */
  live?: boolean;
  children: ReactNode;
};

/**
 * A message block inside the page. "danger" is announced immediately
 * (`role="alert"`), the others politely (`role="status"`).
 *
 * Screen readers do not reliably read a `role="status"` region that is added
 * to the page together with its text. For a result that appears after an
 * action, keep an always-rendered `role="status"` element and change only its
 * text (see the add-to-cart status in `store/variant-picker.tsx`). An Alert
 * placed inside such an element takes `live={false}` so it is not announced
 * twice (see the line messages in `store/cart-line-controls.tsx`).
 */
export function Alert({ tone = "info", title, className, live = true, children }: AlertProps) {
  return (
    <div
      role={live ? (tone === "danger" ? "alert" : "status") : undefined}
      className={cn("rounded-md border px-4 py-3 text-sm", tones[tone], className)}
    >
      {title ? <p className="font-medium">{title}</p> : null}
      <div className={title ? "mt-1" : undefined}>{children}</div>
    </div>
  );
}
