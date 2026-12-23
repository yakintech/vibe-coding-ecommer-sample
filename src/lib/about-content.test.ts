import { describe, expect, it } from "vitest";
import {
  ABOUT_DESCRIPTION,
  ABOUT_FIGURES,
  ABOUT_IMAGE,
  ABOUT_INTRO,
  ABOUT_SECTIONS,
  ABOUT_TITLE,
} from "./about-content";
import { CATEGORIES, SIZES_BY_CATEGORY } from "./catalog";

describe("about page text", () => {
  it("titles the page Hakkımızda", () => {
    expect(ABOUT_TITLE).toBe("Hakkımızda");
  });

  it.each([
    ["description", ABOUT_DESCRIPTION],
    ["intro", ABOUT_INTRO],
  ])("has a non-empty, trimmed %s", (_label, text) => {
    expect(text.trim()).toBe(text);
    expect(text.length).toBeGreaterThan(0);
  });
});

describe("ABOUT_SECTIONS", () => {
  it("includes the story and values sections", () => {
    const titles = ABOUT_SECTIONS.map((section) => section.title);
    expect(titles).toEqual(expect.arrayContaining(["Hikayemiz", "Değerlerimiz"]));
  });

  it("never repeats a section id", () => {
    const ids = ABOUT_SECTIONS.map((section) => section.id);
    expect(new Set(ids).size).toBe(ids.length);
  });

  it.each(ABOUT_SECTIONS.map((section) => [section.title, section]))(
    "gives the %s section an id usable as an element id",
    (_title, section) => {
      expect(section.id).toMatch(/^[a-z][a-z0-9-]*$/);
    },
  );

  it.each(ABOUT_SECTIONS.map((section) => [section.title, section]))(
    "gives the %s section at least one non-empty, distinct paragraph",
    (_title, section) => {
      expect(section.paragraphs.length).toBeGreaterThanOrEqual(1);
      for (const paragraph of section.paragraphs) {
        expect(paragraph.trim().length).toBeGreaterThan(0);
      }
      expect(new Set(section.paragraphs).size).toBe(section.paragraphs.length);
    },
  );

  it("is plain serializable data", () => {
    expect(structuredClone(ABOUT_SECTIONS)).toEqual(ABOUT_SECTIONS);
  });
});

describe("ABOUT_FIGURES", () => {
  const valueOf = (id: string) => ABOUT_FIGURES.find((figure) => figure.id === id)?.value;

  it("counts the catalog's categories", () => {
    expect(valueOf("categories")).toBe(String(CATEGORIES.length));
    expect(valueOf("categories")).toBe("2");
  });

  it("counts the T-shirt letter sizes", () => {
    expect(valueOf("tshirt-sizes")).toBe(String(SIZES_BY_CATEGORY.tshirt.length));
    expect(valueOf("tshirt-sizes")).toBe("6");
  });

  it("counts the sock size ranges separately from the T-shirt sizes", () => {
    expect(valueOf("sock-sizes")).toBe(String(SIZES_BY_CATEGORY.socks.length));
    expect(valueOf("sock-sizes")).toBe("2");
  });

  it("never repeats a figure id", () => {
    const ids = ABOUT_FIGURES.map((figure) => figure.id);
    expect(new Set(ids).size).toBe(ids.length);
  });

  it.each(ABOUT_FIGURES.map((figure) => [figure.id, figure]))(
    "shows a non-empty label for the %s figure",
    (_id, figure) => {
      expect(figure.label.trim().length).toBeGreaterThan(0);
    },
  );

  it("is plain serializable data", () => {
    expect(structuredClone(ABOUT_FIGURES)).toEqual(ABOUT_FIGURES);
  });
});

describe("ABOUT_IMAGE", () => {
  it("is a local site-relative path, never protocol-relative or remote", () => {
    expect(ABOUT_IMAGE.src.startsWith("/")).toBe(true);
    expect(ABOUT_IMAGE.src.startsWith("//")).toBe(false);
    expect(ABOUT_IMAGE.src.startsWith("/\\")).toBe(false);
    expect(ABOUT_IMAGE.src).not.toMatch(/^[a-z][a-z0-9+.-]*:/i);
  });

  it("is a raster image, not an SVG", () => {
    expect(ABOUT_IMAGE.src).toMatch(/\.(png|webp)$/i);
  });

  it("has a non-empty Turkish alt text", () => {
    expect(ABOUT_IMAGE.alt.trim().length).toBeGreaterThan(0);
    expect(ABOUT_IMAGE.alt).toMatch(/[çğıöşüÇĞİÖŞÜ]/);
  });

  it("is 1200×800", () => {
    expect(ABOUT_IMAGE.width).toBe(1200);
    expect(ABOUT_IMAGE.height).toBe(800);
  });

  it("is plain serializable data", () => {
    expect(structuredClone(ABOUT_IMAGE)).toEqual(ABOUT_IMAGE);
  });
});
