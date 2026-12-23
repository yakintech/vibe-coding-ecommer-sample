import {
  SEARCH_QUERY_MAX_LENGTH,
  SEARCH_QUERY_MIN_LENGTH,
  searchQuerySchema,
} from "@/lib/validators/product";

export { SEARCH_QUERY_MAX_LENGTH, SEARCH_QUERY_MIN_LENGTH };

/** Address of the search page. The header search form submits here with GET. */
export const SEARCH_PATH = "/ara";

/** Name of the search parameter that carries the search text. */
export const SEARCH_PARAM = "q";

/**
 * What the search page should do with its `q` parameter.
 * - `empty`: no search was asked for (missing, blank, repeated or not a string).
 * - `too-short` / `too-long` / `invalid`: a search was asked for but must not run.
 * - `ok`: run the search with `query`.
 *
 * `input` is the trimmed text to put back into the search box, cut to the
 * maximum length. It is for display only; never pass it to a query.
 */
export type SearchPageState =
  | { status: "empty" }
  | { status: "too-short"; input: string }
  | { status: "too-long"; input: string }
  | { status: "invalid"; input: string }
  | { status: "ok"; query: string; input: string };

/**
 * Reads the raw `searchParams.q` value. Only a single string can lead to a
 * search; an array (a repeated `?q=`), an object or anything else counts as
 * no search at all, so it never reaches the query.
 */
export function parseSearchParam(value: unknown): SearchPageState {
  if (typeof value !== "string") return { status: "empty" };

  const trimmed = value.trim();
  if (trimmed === "") return { status: "empty" };

  const input = trimmed.slice(0, SEARCH_QUERY_MAX_LENGTH);
  const parsed = searchQuerySchema.safeParse(value);
  if (parsed.success) return { status: "ok", query: parsed.data, input: parsed.data };

  const code = parsed.error.issues[0]?.code;
  if (code === "too_small") return { status: "too-short", input };
  if (code === "too_big") return { status: "too-long", input };
  return { status: "invalid", input };
}

/** Turkish notice for a search that was not run, or `null` when there is none. */
export function searchNotice(state: SearchPageState): string | null {
  switch (state.status) {
    case "too-short":
      return `Arama için en az ${SEARCH_QUERY_MIN_LENGTH} karakter yazın.`;
    case "too-long":
      return `Arama en fazla ${SEARCH_QUERY_MAX_LENGTH} karakter olabilir.`;
    case "invalid":
      return "Arama metni geçersiz karakterler içeriyor.";
    default:
      return null;
  }
}

/** Text to put back into the page's search box: the visitor's text, or nothing. */
export function searchInputValue(state: SearchPageState): string {
  return state.status === "empty" ? "" : state.input;
}
