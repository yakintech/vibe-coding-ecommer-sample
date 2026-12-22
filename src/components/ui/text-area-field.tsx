import type { ComponentProps } from "react";
import { cn, fieldAria } from "@/lib/ui";

export const textAreaClass =
  "block min-h-32 w-full resize-y rounded-md border border-border-strong bg-background px-3 py-2.5 text-sm leading-6 text-foreground " +
  "placeholder:text-muted " +
  "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring " +
  "disabled:cursor-not-allowed disabled:bg-surface disabled:text-muted " +
  "aria-invalid:border-danger";

export function TextArea({ className, ...props }: ComponentProps<"textarea">) {
  return <textarea className={cn(textAreaClass, className)} {...props} />;
}

type TextAreaFieldProps = Omit<ComponentProps<"textarea">, "id"> & {
  /** Required: ties the label, hint and error to the textarea. */
  id: string;
  label: string;
  hint?: string;
  /** Validation message; when set the textarea is marked invalid. */
  error?: string | null;
};

/** A labelled multi-line text field with optional hint and error text, wired for screen readers. */
export function TextAreaField({ id, label, hint, error, className, ...props }: TextAreaFieldProps) {
  const aria = fieldAria(id, { hint, error });
  return (
    <div className={className}>
      <label htmlFor={id} className="text-sm font-medium">
        {label}
      </label>
      <TextArea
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
