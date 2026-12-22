import type { ComponentProps, ReactNode } from "react";
import { cn } from "@/lib/ui";

const chipClass =
  "flex min-h-11 min-w-12 cursor-pointer items-center justify-center rounded-md border border-border-strong px-3 text-sm " +
  "peer-checked:border-primary peer-checked:bg-primary peer-checked:text-on-primary " +
  "peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-ring " +
  "peer-disabled:cursor-not-allowed peer-disabled:opacity-40";

type ChoiceChipProps = Omit<ComponentProps<"input">, "type" | "className" | "children"> & {
  /** "radio" picks one of a group (size, color); "checkbox" toggles each (filters). */
  type?: "radio" | "checkbox";
  children: ReactNode;
  /** Applied to the visible chip. */
  className?: string;
};

/**
 * A radio or checkbox drawn as a chip. Group them inside a `<fieldset>` with
 * a `<legend>` and give radios the same `name`.
 */
export function ChoiceChip({ type = "radio", children, className, ...props }: ChoiceChipProps) {
  return (
    <label>
      <input type={type} className="peer sr-only" {...props} />
      <span className={cn(chipClass, className)}>{children}</span>
    </label>
  );
}
