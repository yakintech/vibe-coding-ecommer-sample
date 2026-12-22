import type { ComponentProps } from "react";
import { cn, fieldAria } from "@/lib/ui";

export const inputClass =
  "block h-11 w-full rounded-md border border-border-strong bg-background px-3 text-sm text-foreground " +
  "placeholder:text-muted " +
  "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring " +
  "disabled:cursor-not-allowed disabled:bg-surface disabled:text-muted " +
  "aria-invalid:border-danger";

export function Input({ className, ...props }: ComponentProps<"input">) {
  return <input className={cn(inputClass, className)} {...props} />;
}

type TextFieldProps = Omit<ComponentProps<"input">, "id"> & {
  /** Required: ties the label, hint and error to the input. */
  id: string;
  label: string;
  hint?: string;
  /** Validation message; when set the input is marked invalid. */
  error?: string | null;
};

/** A labelled input with optional hint and error text, wired for screen readers. */
export function TextField({ id, label, hint, error, className, ...props }: TextFieldProps) {
  const aria = fieldAria(id, { hint, error });
  return (
    <div className={className}>
      <label htmlFor={id} className="text-sm font-medium">
        {label}
      </label>
      <Input
        id={id}
        aria-invalid={aria.invalid || undefined}
        aria-describedby={aria.describedBy}
        className="mt-2"
        {...props}
      />
      {hint ? (
        <p id={aria.hintId} className="mt-2 text-sm text-muted">
          {hint}
        </p>
      ) : null}
      {error ? (
        <p id={aria.errorId} className="mt-2 text-sm text-danger">
          {error}
        </p>
      ) : null}
    </div>
  );
}
