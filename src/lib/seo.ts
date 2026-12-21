const META_DESCRIPTION_MAX = 160;

/**
 * Turns free text into a meta description: whitespace collapsed to single
 * spaces and cut to 160 characters. Returns `undefined` for blank text; the
 * caller should then leave `description` out of its metadata so the site-wide
 * one applies.
 */
export function toMetaDescription(text: string): string | undefined {
  const collapsed = text.replace(/\s+/g, " ").trim();
  if (!collapsed) return undefined;
  return collapsed.length > META_DESCRIPTION_MAX
    ? `${collapsed.slice(0, META_DESCRIPTION_MAX - 1).trimEnd()}…`
    : collapsed;
}
