import { legalPageByPath, type LegalPage } from "@/lib/legal-content";

/**
 * The legal page at `path` for a page file that knows its own address. A
 * missing entry is a programming error, so it throws instead of rendering an
 * empty page; the throw happens when the module loads, so the build fails.
 */
export function requireLegalPage(path: string): LegalPage {
  const page = legalPageByPath(path);
  if (!page) {
    throw new Error(`No legal page is defined for ${path}`);
  }
  return page;
}

/** Element id of a legal section's heading, used by `aria-labelledby`. */
export function legalSectionHeadingId(sectionId: string): string {
  return `legal-${sectionId}`;
}
