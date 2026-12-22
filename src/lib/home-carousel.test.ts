import { describe, expect, it } from "vitest";
import {
  AUTO_ADVANCE_INTERVAL_MS,
  HOME_SLIDES,
  nextSlideIndex,
  normalizeSlideIndex,
  previousSlideIndex,
  shouldAutoAdvance,
  slideDirectionForKey,
  slideLabel,
  stepSlideIndex,
  type AutoAdvanceState,
} from "./home-carousel";

const BAD_INDEXES: [string, number][] = [
  ["NaN", Number.NaN],
  ["Infinity", Number.POSITIVE_INFINITY],
  ["-Infinity", Number.NEGATIVE_INFINITY],
  ["a fraction", 1.5],
  ["a negative fraction", -0.5],
  ["a negative number", -1],
  ["a large negative number", -7],
  ["the count itself", 3],
  ["far past the end", 100],
  ["MAX_SAFE_INTEGER", Number.MAX_SAFE_INTEGER],
];

const BAD_COUNTS: [string, number][] = [
  ["an empty list", 0],
  ["a negative count", -3],
  ["a fractional count", 2.5],
  ["NaN count", Number.NaN],
  ["Infinity count", Number.POSITIVE_INFINITY],
];

function expectExistingIndex(result: number, count: number) {
  expect(Number.isInteger(result)).toBe(true);
  expect(result).toBeGreaterThanOrEqual(0);
  expect(result).toBeLessThan(count);
}

describe("HOME_SLIDES", () => {
  it("has at least three slides", () => {
    expect(HOME_SLIDES.length).toBeGreaterThanOrEqual(3);
  });

  it("gives every slide a unique, non-empty id", () => {
    const ids = HOME_SLIDES.map((slide) => slide.id);
    expect(new Set(ids).size).toBe(ids.length);
    for (const id of ids) expect(id.trim()).not.toBe("");
  });

  it("gives every slide a non-empty title and description", () => {
    for (const slide of HOME_SLIDES) {
      expect(slide.title.trim()).not.toBe("");
      expect(slide.description.trim()).not.toBe("");
    }
  });

  it("carries no link on any slide", () => {
    for (const slide of HOME_SLIDES) {
      expect(slide).not.toHaveProperty("href");
      expect(Object.keys(slide).sort()).toEqual(["description", "id", "title"]);
    }
  });
});

describe("AUTO_ADVANCE_INTERVAL_MS", () => {
  it("is five seconds", () => {
    expect(AUTO_ADVANCE_INTERVAL_MS).toBe(5000);
  });
});

describe("nextSlideIndex", () => {
  it.each([
    [0, 1],
    [1, 2],
    [2, 0],
  ])("moves from slide %i to slide %i in a list of three", (from, to) => {
    expect(nextSlideIndex(from, 3)).toBe(to);
  });

  it("wraps from the last real slide back to the first", () => {
    const last = HOME_SLIDES.length - 1;
    expect(nextSlideIndex(last, HOME_SLIDES.length)).toBe(0);
  });

  it("stays on the only slide when there is just one", () => {
    expect(nextSlideIndex(0, 1)).toBe(0);
  });

  it.each(BAD_INDEXES)("returns an existing slide for %s", (_label, index) => {
    expectExistingIndex(nextSlideIndex(index, 3), 3);
  });

  it.each(BAD_COUNTS)("never returns NaN or a fraction for %s", (_label, count) => {
    const result = nextSlideIndex(0, count);
    expect(Number.isInteger(result)).toBe(true);
    expect(result).toBeGreaterThanOrEqual(0);
  });
});

describe("previousSlideIndex", () => {
  it.each([
    [2, 1],
    [1, 0],
    [0, 2],
  ])("moves from slide %i to slide %i in a list of three", (from, to) => {
    expect(previousSlideIndex(from, 3)).toBe(to);
  });

  it("wraps from the first real slide to the last", () => {
    expect(previousSlideIndex(0, HOME_SLIDES.length)).toBe(HOME_SLIDES.length - 1);
  });

  it("stays on the only slide when there is just one", () => {
    expect(previousSlideIndex(0, 1)).toBe(0);
  });

  it.each(BAD_INDEXES)("returns an existing slide for %s", (_label, index) => {
    expectExistingIndex(previousSlideIndex(index, 3), 3);
  });

  it.each(BAD_COUNTS)("never returns NaN or a fraction for %s", (_label, count) => {
    const result = previousSlideIndex(0, count);
    expect(Number.isInteger(result)).toBe(true);
    expect(result).toBeGreaterThanOrEqual(0);
  });
});

describe("normalizeSlideIndex (going to a slide from a dot)", () => {
  it.each([0, 1, 2])("keeps the in-range index %i as it is", (index) => {
    expect(normalizeSlideIndex(index, 3)).toBe(index);
  });

  it.each([
    ["one past the end", 3, 0],
    ["two past the end", 4, 1],
    ["minus one", -1, 2],
    ["minus three", -3, 0],
  ])("wraps %s into the list", (_label, index, expected) => {
    expect(normalizeSlideIndex(index, 3)).toBe(expected);
  });

  it.each(BAD_INDEXES)("turns %s into an existing slide", (_label, index) => {
    expectExistingIndex(normalizeSlideIndex(index, 3), 3);
  });

  it.each(BAD_COUNTS)("never returns NaN or a fraction for %s", (_label, count) => {
    const result = normalizeSlideIndex(1, count);
    expect(Number.isInteger(result)).toBe(true);
    expect(result).toBeGreaterThanOrEqual(0);
  });

  it("does not return -0 for a negative multiple of the count", () => {
    expect(Object.is(normalizeSlideIndex(-3, 3), 0)).toBe(true);
  });
});

describe("slideLabel", () => {
  it("labels each home slide as 'x / n', counting from one", () => {
    const n = HOME_SLIDES.length;
    expect(HOME_SLIDES.map((_slide, i) => slideLabel(i, n))).toEqual(
      HOME_SLIDES.map((_slide, i) => `${i + 1} / ${n}`),
    );
  });

  it.each([
    [0, "1 / 3"],
    [1, "2 / 3"],
    [2, "3 / 3"],
  ])("labels slide index %i as %s", (index, label) => {
    expect(slideLabel(index, 3)).toBe(label);
  });

  it.each([
    ["one past the end", 3],
    ["minus one", -1],
    ["NaN", Number.NaN],
    ["a fraction", 1.5],
  ])("never names a slide outside 1..n for %s", (_label, index) => {
    const match = /^(\d+) \/ 3$/.exec(slideLabel(index, 3));
    expect(match).not.toBeNull();
    const position = Number(match?.[1]);
    expect(position).toBeGreaterThanOrEqual(1);
    expect(position).toBeLessThanOrEqual(3);
  });
});

describe("slideDirectionForKey", () => {
  it("maps the left arrow to the previous slide", () => {
    expect(slideDirectionForKey("ArrowLeft")).toBe("previous");
  });

  it("maps the right arrow to the next slide", () => {
    expect(slideDirectionForKey("ArrowRight")).toBe("next");
  });

  it.each(["ArrowUp", "ArrowDown", "Tab", "Enter", " ", "Home", "End", "Escape", "a", "", "arrowleft"])(
    "leaves the carousel alone for the key %j",
    (key) => {
      expect(slideDirectionForKey(key)).toBeNull();
    },
  );
});

describe("stepSlideIndex", () => {
  it("goes to the next slide and wraps after the last", () => {
    expect(stepSlideIndex(0, 3, "next")).toBe(1);
    expect(stepSlideIndex(2, 3, "next")).toBe(0);
  });

  it("goes to the previous slide and wraps before the first", () => {
    expect(stepSlideIndex(2, 3, "previous")).toBe(1);
    expect(stepSlideIndex(0, 3, "previous")).toBe(2);
  });

  it("turns the left arrow into a step back and the right arrow into a step forward", () => {
    const left = slideDirectionForKey("ArrowLeft");
    const right = slideDirectionForKey("ArrowRight");
    if (left === null || right === null) throw new Error("arrow keys must map to a direction");
    expect(stepSlideIndex(1, 3, left)).toBe(0);
    expect(stepSlideIndex(1, 3, right)).toBe(2);
  });

  it.each(BAD_INDEXES)("returns an existing slide for %s in both directions", (_label, index) => {
    expectExistingIndex(stepSlideIndex(index, 3, "next"), 3);
    expectExistingIndex(stepSlideIndex(index, 3, "previous"), 3);
  });
});

describe("shouldAutoAdvance", () => {
  const idle: AutoAdvanceState = {
    slideCount: 3,
    hovered: false,
    focused: false,
    reducedMotion: false,
  };

  it("advances with several slides, no pointer, no focus and motion allowed", () => {
    expect(shouldAutoAdvance(idle)).toBe(true);
  });

  it("advances with exactly two slides", () => {
    expect(shouldAutoAdvance({ ...idle, slideCount: 2 })).toBe(true);
  });

  it.each<[string, Partial<AutoAdvanceState>]>([
    ["the pointer is over the carousel", { hovered: true }],
    ["focus is inside the carousel", { focused: true }],
    ["reduced motion is requested", { reducedMotion: true }],
    ["there is only one slide", { slideCount: 1 }],
    ["there are no slides", { slideCount: 0 }],
    ["the slide count is negative", { slideCount: -2 }],
    ["the slide count is NaN", { slideCount: Number.NaN }],
    ["hovered and focused at once", { hovered: true, focused: true }],
  ])("does not advance when %s", (_label, change) => {
    expect(shouldAutoAdvance({ ...idle, ...change })).toBe(false);
  });

  it("advances for the real home slides when nothing holds it", () => {
    expect(shouldAutoAdvance({ ...idle, slideCount: HOME_SLIDES.length })).toBe(true);
  });
});
