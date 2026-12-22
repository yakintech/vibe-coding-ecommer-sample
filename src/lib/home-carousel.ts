/** One slide of the home page carousel. Slides have no image and no link yet. */
export type HomeSlide = {
  /** Stable key for rendering; also usable as an element id suffix. */
  id: string;
  title: string;
  description: string;
};

/** The slides on the home page, in display order. */
export const HOME_SLIDES: readonly HomeSlide[] = [
  {
    id: "new-tshirts",
    title: "Yeni tişörtler",
    description: "Sezonun yeni renkleri ve kesimleri vitrinde.",
  },
  {
    id: "socks",
    title: "Her güne bir çorap",
    description: "Rahat, nefes alan ve renkli çoraplar.",
  },
  {
    id: "basics",
    title: "Gardırobun temelleri",
    description: "Her şeyle uyan sade tişörtler ve çoraplar.",
  },
];

/** How long a slide stays before the carousel moves on by itself. */
export const AUTO_ADVANCE_INTERVAL_MS = 5000;

/** `aria-roledescription` of the carousel region. */
export const CAROUSEL_ROLE_DESCRIPTION = "slayt gösterisi";

/** `aria-roledescription` of each slide. */
export const SLIDE_ROLE_DESCRIPTION = "slayt";

export const CAROUSEL_LABEL = "Öne çıkanlar";
export const PREVIOUS_SLIDE_LABEL = "Önceki slayt";
export const NEXT_SLIDE_LABEL = "Sonraki slayt";

function isValidCount(count: number): boolean {
  return Number.isSafeInteger(count) && count > 0;
}

/**
 * Brings any index into `0..count-1`, wrapping around in both directions
 * (`-1` is the last slide, `count` is the first). A non-integer index is
 * truncated toward zero; a non-finite index, or a list with no slides, gives `0`.
 */
export function normalizeSlideIndex(index: number, count: number): number {
  if (!isValidCount(count) || !Number.isFinite(index)) return 0;
  const whole = Math.trunc(index);
  return ((whole % count) + count) % count;
}

/** The slide after `index`; after the last one comes the first. */
export function nextSlideIndex(index: number, count: number): number {
  return normalizeSlideIndex(normalizeSlideIndex(index, count) + 1, count);
}

/** The slide before `index`; before the first one comes the last. */
export function previousSlideIndex(index: number, count: number): number {
  return normalizeSlideIndex(normalizeSlideIndex(index, count) - 1, count);
}

/** What a screen reader reads for a slide: "1 / 3". `index` is zero-based. */
export function slideLabel(index: number, count: number): string {
  if (!isValidCount(count)) return "0 / 0";
  return `${normalizeSlideIndex(index, count) + 1} / ${count}`;
}

export type SlideDirection = "previous" | "next";

/** ←/→ move the carousel; every other key is left alone (`null`). */
export function slideDirectionForKey(key: string): SlideDirection | null {
  if (key === "ArrowLeft") return "previous";
  if (key === "ArrowRight") return "next";
  return null;
}

/** The slide a direction leads to from `index`. */
export function stepSlideIndex(index: number, count: number, direction: SlideDirection): number {
  return direction === "next" ? nextSlideIndex(index, count) : previousSlideIndex(index, count);
}

export type AutoAdvanceState = {
  slideCount: number;
  /** The pointer is over the carousel. */
  hovered: boolean;
  /** Keyboard focus is somewhere inside the carousel. */
  focused: boolean;
  /** The user asked for reduced motion (`prefers-reduced-motion: reduce`). */
  reducedMotion: boolean;
};

/**
 * Whether the carousel should move on by itself. Never with fewer than two
 * slides, never under reduced motion, and not while hovered or focused.
 */
export function shouldAutoAdvance(state: AutoAdvanceState): boolean {
  if (!Number.isSafeInteger(state.slideCount) || state.slideCount < 2) return false;
  return !state.reducedMotion && !state.hovered && !state.focused;
}
