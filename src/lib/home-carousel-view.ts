/** Label of the group of dot buttons under the home page carousel. */
export const SLIDE_PICKER_LABEL = "Slayt seçin";

/**
 * `aria-live` of the slide area. While the carousel turns by itself it stays
 * silent ("off") so the reader is not interrupted every few seconds; once it
 * stops (hover, focus, reduced motion) a slide change the user made is read
 * out ("polite").
 */
export function carouselLiveMode(autoAdvancing: boolean): "off" | "polite" {
  return autoAdvancing ? "off" : "polite";
}
