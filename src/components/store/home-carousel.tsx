"use client";

import {
  useCallback,
  useEffect,
  useId,
  useState,
  useSyncExternalStore,
  type FocusEvent,
  type KeyboardEvent,
} from "react";
import { Button } from "@/components/ui/button";
import { ChevronLeftIcon, ChevronRightIcon } from "@/components/ui/icons";
import {
  AUTO_ADVANCE_INTERVAL_MS,
  CAROUSEL_LABEL,
  CAROUSEL_ROLE_DESCRIPTION,
  HOME_SLIDES,
  NEXT_SLIDE_LABEL,
  normalizeSlideIndex,
  PREVIOUS_SLIDE_LABEL,
  previousSlideIndex,
  nextSlideIndex,
  shouldAutoAdvance,
  SLIDE_ROLE_DESCRIPTION,
  slideDirectionForKey,
  slideLabel,
  stepSlideIndex,
} from "@/lib/home-carousel";
import { carouselLiveMode, SLIDE_PICKER_LABEL } from "@/lib/home-carousel-view";

const REDUCED_MOTION_QUERY = "(prefers-reduced-motion: reduce)";

function subscribeToReducedMotion(onChange: () => void) {
  const query = window.matchMedia(REDUCED_MOTION_QUERY);
  query.addEventListener("change", onChange);
  return () => query.removeEventListener("change", onChange);
}

/** Server HTML assumes reduced motion, so nothing moves before the browser has said otherwise. */
function usePrefersReducedMotion(): boolean {
  return useSyncExternalStore(
    subscribeToReducedMotion,
    () => window.matchMedia(REDUCED_MOTION_QUERY).matches,
    () => true,
  );
}

export function HomeCarousel() {
  const slidesId = useId();
  const slides = HOME_SLIDES;
  const count = slides.length;
  const [index, setIndex] = useState(0);
  const [hovered, setHovered] = useState(false);
  const [focused, setFocused] = useState(false);
  const reducedMotion = usePrefersReducedMotion();
  const autoAdvancing = shouldAutoAdvance({ slideCount: count, hovered, focused, reducedMotion });

  // Restarts on every slide change, so a manual change gets a full interval too.
  useEffect(() => {
    if (!autoAdvancing) return;
    const timer = window.setTimeout(
      () => setIndex((current) => nextSlideIndex(current, count)),
      AUTO_ADVANCE_INTERVAL_MS,
    );
    return () => window.clearTimeout(timer);
  }, [autoAdvancing, index, count]);

  const goTo = useCallback((target: number) => setIndex(normalizeSlideIndex(target, count)), [count]);

  function handleKeyDown(event: KeyboardEvent<HTMLElement>) {
    const direction = slideDirectionForKey(event.key);
    if (direction === null) return;
    event.preventDefault();
    setIndex((current) => stepSlideIndex(current, count, direction));
  }

  function handleBlur(event: FocusEvent<HTMLElement>) {
    const next = event.relatedTarget;
    if (!(next instanceof Node) || !event.currentTarget.contains(next)) setFocused(false);
  }

  if (count === 0) return null;

  return (
    <section
      aria-roledescription={CAROUSEL_ROLE_DESCRIPTION}
      aria-label={CAROUSEL_LABEL}
      onKeyDown={handleKeyDown}
      onFocus={() => setFocused(true)}
      onBlur={handleBlur}
      onPointerEnter={() => setHovered(true)}
      onPointerLeave={() => setHovered(false)}
    >
      <div id={slidesId} aria-live={carouselLiveMode(autoAdvancing)} aria-atomic="false">
        {slides.map((slide, i) => (
          <div
            key={slide.id}
            role="group"
            aria-roledescription={SLIDE_ROLE_DESCRIPTION}
            aria-label={slideLabel(i, count)}
            hidden={i !== index}
            className="flex h-56 flex-col items-center justify-center gap-2 rounded-lg border border-border bg-surface px-6 text-center sm:h-72"
          >
            <p className="text-lg font-semibold tracking-tight text-foreground sm:text-2xl">
              {slide.title}
            </p>
            <p className="max-w-prose text-sm leading-6 text-muted">{slide.description}</p>
          </div>
        ))}
      </div>

      {count > 1 && (
        <div className="mt-3 flex items-center justify-between gap-2">
          <Button
            variant="secondary"
            aria-label={PREVIOUS_SLIDE_LABEL}
            aria-controls={slidesId}
            onClick={() => goTo(previousSlideIndex(index, count))}
          >
            <ChevronLeftIcon />
          </Button>

          <div role="group" aria-label={SLIDE_PICKER_LABEL} className="flex items-center">
            {slides.map((slide, i) => {
              const current = i === index;
              return (
                <Button
                  key={slide.id}
                  variant="ghost"
                  aria-label={slideLabel(i, count)}
                  aria-controls={slidesId}
                  aria-current={current ? "true" : undefined}
                  onClick={() => goTo(i)}
                >
                  <span
                    aria-hidden
                    className={
                      current
                        ? "block h-2.5 w-6 rounded-full bg-primary"
                        : "block size-2.5 rounded-full border border-border-strong bg-background"
                    }
                  />
                </Button>
              );
            })}
          </div>

          <Button
            variant="secondary"
            aria-label={NEXT_SLIDE_LABEL}
            aria-controls={slidesId}
            onClick={() => goTo(nextSlideIndex(index, count))}
          >
            <ChevronRightIcon />
          </Button>
        </div>
      )}
    </section>
  );
}
