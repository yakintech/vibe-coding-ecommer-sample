type ClassValue = string | false | null | undefined;

/**
 * Joins class names, skipping falsy parts. It does not resolve conflicting
 * Tailwind utilities: a later `px-2` does not remove an earlier `px-4`.
 */
export function cn(...parts: ClassValue[]): string {
  return parts.filter((part): part is string => typeof part === "string" && part !== "").join(" ");
}

export type FieldAria = {
  hintId: string | undefined;
  errorId: string | undefined;
  /** Value for `aria-describedby`; the error comes first so it is read first. */
  describedBy: string | undefined;
  invalid: boolean;
};

/** Ids and ARIA wiring that tie a form control to its hint and error text. */
export function fieldAria(
  id: string,
  { hint, error }: { hint?: string | null; error?: string | null },
): FieldAria {
  const hintId = hint ? `${id}-hint` : undefined;
  const errorId = error ? `${id}-error` : undefined;
  const describedBy = [errorId, hintId].filter(Boolean).join(" ") || undefined;
  return { hintId, errorId, describedBy, invalid: errorId !== undefined };
}
