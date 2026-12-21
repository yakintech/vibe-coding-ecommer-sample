import { describe, expect, it } from "vitest";
import { toMetaDescription } from "./seo";

describe("toMetaDescription", () => {
  it("returns short text unchanged", () => {
    expect(toMetaDescription("%100 pamuk, düz kesim basic tişört.")).toBe(
      "%100 pamuk, düz kesim basic tişört.",
    );
  });

  it("collapses line breaks and repeated spaces into single spaces", () => {
    expect(toMetaDescription("  %100 pamuk.\n\nDüz   kesim.\t")).toBe("%100 pamuk. Düz kesim.");
  });

  it.each(["", "   ", "\n\t"])("returns undefined for blank text %j", (text) => {
    expect(toMetaDescription(text)).toBeUndefined();
  });

  it("keeps text that is exactly at the limit", () => {
    const text = "a".repeat(160);
    expect(toMetaDescription(text)).toBe(text);
  });

  it("cuts longer text to the limit and ends it with an ellipsis", () => {
    const result = toMetaDescription("a".repeat(161));
    expect(result).toHaveLength(160);
    expect(result).toBe(`${"a".repeat(159)}…`);
  });

  it("does not leave a space before the ellipsis", () => {
    const result = toMetaDescription(`${"a".repeat(158)} bbb`);
    expect(result).toBe(`${"a".repeat(158)}…`);
  });
});
