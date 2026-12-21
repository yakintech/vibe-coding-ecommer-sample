import { describe, expect, it } from "vitest";
import { slugify } from "./slug";

describe("slugify", () => {
  it("converts Turkish characters", () => {
    expect(slugify("Çizgili Öğrenci Çorabı")).toBe("cizgili-ogrenci-corabi");
    expect(slugify("Şık Üçlü Paket")).toBe("sik-uclu-paket");
  });

  it("handles dotted and dotless capital I", () => {
    expect(slugify("İSTANBUL IŞIK")).toBe("istanbul-isik");
  });

  it("collapses separators and trims hyphens", () => {
    expect(slugify("  Siyah  Basic -- Tişört!  ")).toBe("siyah-basic-tisort");
  });
});
