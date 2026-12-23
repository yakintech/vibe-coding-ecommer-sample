/** Every character with a special meaning in a regex, `-` included. */
const REGEX_METACHARACTERS = /[\\^$.*+?()[\]{}|/-]/g;

/**
 * Escapes `text` so a regex built from it matches the text literally:
 * `.*` matches a dot followed by a star, `(` matches a parenthesis.
 */
export function escapeRegex(text: string): string {
  return text.replace(REGEX_METACHARACTERS, "\\$&");
}

// MongoDB's case-insensitive regex folds ç/Ç, ş/Ş, ğ/Ğ, ö/Ö, ü/Ü but not the
// Turkish i pairs: to it, İ is not the capital of i and ı is not the small
// letter of I. These classes add the Turkish pair; the `i` option still
// adds the English one, so "i" also finds "BASIC" and "I" also finds "basic".
const TURKISH_I_CLASSES: Record<string, string> = {
  i: "[iİ]",
  İ: "[iİ]",
  ı: "[ıI]",
  I: "[ıI]",
};

/**
 * Regex source that finds `query` anywhere in a product name. Meant for a
 * `$regex` with the `i` option. Every character is matched literally; only
 * the Turkish i letters become a small character class.
 */
export function searchNamePattern(query: string): string {
  return Array.from(query, (char) => TURKISH_I_CLASSES[char] ?? escapeRegex(char)).join("");
}
