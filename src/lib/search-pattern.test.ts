import { describe, expect, it } from "vitest";
import { escapeRegex, searchNamePattern } from "./search-pattern";

// Stand-in for MongoDB's `$regex` with `$options: "i"`. JavaScript and PCRE
// agree on the escapes and the case folding these tests rely on.
function finds(query: string, name: string): boolean {
  return new RegExp(searchNamePattern(query), "i").test(name);
}

const ASCII_PUNCTUATION = [..."!\"#$%&'()*+,-./:;<=>?@[\\]^_`{|}~"];

describe("escapeRegex", () => {
  it.each(ASCII_PUNCTUATION)("makes %j match only itself", (char) => {
    const regex = new RegExp(`^${escapeRegex(char)}$`);
    expect(regex.test(char)).toBe(true);
    expect(regex.test("a")).toBe(false);
    expect(regex.test("")).toBe(false);
  });

  it("leaves letters, digits and Turkish characters unchanged", () => {
    expect(escapeRegex("Basic 42 çğıöşü ÇĞİÖŞÜ")).toBe("Basic 42 çğıöşü ÇĞİÖŞÜ");
  });
});

describe("searchNamePattern", () => {
  it("finds the text anywhere in the name, ignoring case", () => {
    expect(finds("basic", "Siyah Basic Tişört")).toBe(true);
    expect(finds("BASIC", "siyah basic tişört")).toBe(true);
    expect(finds("sic Ti", "Siyah Basic Tişört")).toBe(true);
    expect(finds("basic", "Çizgili Çorap")).toBe(false);
  });

  it("does not turn .* into a match-everything pattern", () => {
    expect(finds(".*", "Siyah Basic Tişört")).toBe(false);
    expect(finds(".*", "Tişört .* Serisi")).toBe(true);
  });

  it.each([
    ["an unbalanced parenthesis", "(", "Tişört (Siyah", "Tişört Siyah"],
    ["an unbalanced bracket", "[", "Çorap [41-45]", "Çorap 41-45"],
    ["a trailing backslash", "a\\", "Ba\\sic", "Basic"],
    ["a dollar sign", "$ne", "Kampanya $ne", "Kampanya ne"],
    ["a caret", "^Ba", "x^Basic", "Basic"],
    ["a plus", "a+", "Tişört a+", "Tişört aa"],
    ["a question mark", "c?", "Basic?", "Basi"],
    ["a pipe", "a|zz", "a|zz", "Basic"],
    ["braces", "a{2}", "a{2}", "aa"],
    ["a hyphen", "41-45", "Çorap 41-45", "Çorap 4145"],
  ])("matches %s literally", (_label, query, literal, wouldMatchAsRegex) => {
    expect(() => searchNamePattern(query)).not.toThrow();
    expect(finds(query, literal)).toBe(true);
    expect(finds(query, wouldMatchAsRegex)).toBe(false);
  });

  it.each([
    ["dotted capital İ finds dotted small i", "İnce", "ince tişört"],
    ["dotted small i finds dotted capital İ", "ince", "İNCE TİŞÖRT"],
    ["dotless small ı finds dotless capital I", "kırmızı", "KIRMIZI ÇORAP"],
    ["dotless capital I finds dotless small ı", "KIRMIZI", "kırmızı çorap"],
    ["ş, ğ, ç, ö, ü fold case", "ŞĞÇÖÜ", "şğçöü"],
  ])("handles Turkish letters: %s", (_label, query, name) => {
    expect(finds(query, name)).toBe(true);
  });

  it("keeps the Turkish i letters inside a literal match", () => {
    // The class for İ must not swallow the escaping of what follows it.
    expect(finds("İ.", "İ.")).toBe(true);
    expect(finds("İ.", "İx")).toBe(false);
  });
});
