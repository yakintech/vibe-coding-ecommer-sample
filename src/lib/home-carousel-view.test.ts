import { describe, expect, it } from "vitest";
import { carouselLiveMode } from "./home-carousel-view";
import { shouldAutoAdvance } from "./home-carousel";

describe("carouselLiveMode", () => {
  it("keeps the slide area silent while the carousel turns by itself", () => {
    expect(carouselLiveMode(true)).toBe("off");
  });

  it("announces slide changes politely once the carousel stops turning", () => {
    expect(carouselLiveMode(false)).toBe("polite");
  });

  it.each([
    ["hovered", { hovered: true, focused: false, reducedMotion: false }],
    ["focused", { hovered: false, focused: true, reducedMotion: false }],
    ["reduced motion", { hovered: false, focused: false, reducedMotion: true }],
  ])("is polite when the carousel is held by %s", (_label, state) => {
    expect(carouselLiveMode(shouldAutoAdvance({ slideCount: 3, ...state }))).toBe("polite");
  });

  it("is off when nothing holds the carousel", () => {
    expect(
      carouselLiveMode(
        shouldAutoAdvance({ slideCount: 3, hovered: false, focused: false, reducedMotion: false }),
      ),
    ).toBe("off");
  });
});
