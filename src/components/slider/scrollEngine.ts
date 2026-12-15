import { isRtl } from "../../shared/direction";
import type { Engine, EngineOptions } from "./engine";

const SETTLE_MS = 120;
const SETTLE_MAX_MS = 1200;
/** A slide counts as shown once more than half of it is in the track. */
const THRESHOLD = 0.55;
/** Below the threshold by a margin for rounding at the crossing. */
const VISIBLE_RATIO = 0.5;

/**
 * The scrolling engine: the browser scrolls and snaps (`scroll-snap-type`,
 * compositor-driven, native momentum, interruptible), this only watches
 * which slides are mostly visible and can scroll to one. No scroll listener
 * runs per frame: one IntersectionObserver reports the visible set.
 */
export function createScrollEngine(opts: EngineOptions): Engine {
  const { track, slides, onIndex, align } = opts;
  const visible = new Set<number>();
  const indexOf = new Map<Element, number>();
  slides.forEach((s, i) => {
    indexOf.set(s, i);
  });

  let current = -1;
  const initial = Math.min(Math.max(0, opts.initial ?? 0), slides.length - 1);
  // While a requested scroll is under way, intermediate slides are not
  // reported: only the destination (or wherever it settles).
  let target: number | null = null;
  let settleTimer = 0;
  let maxTimer = 0;
  let instantTimer = 0;

  function resting(): number {
    if (visible.size === 0) return Math.max(current, 0);
    const sorted = [...visible].sort((a, b) => a - b);
    return (
      align === "center"
        ? sorted[Math.floor((sorted.length - 1) / 2)]
        : sorted[0]
    ) as number;
  }

  function report(byUser: boolean): void {
    const next = resting();
    if (next === current) return;
    current = next;
    onIndex(next, byUser);
  }

  function endTarget(): void {
    window.clearTimeout(settleTimer);
    window.clearTimeout(maxTimer);
    if (target === null) return;
    target = null;
    report(false);
  }

  const observer = new IntersectionObserver(
    (entries) => {
      for (const entry of entries) {
        const i = indexOf.get(entry.target);
        if (i === undefined) continue;
        // By the ratio, not isIntersecting: per spec (Firefox, Safari) that
        // stays true for any sliver, such as the slide peeking before the
        // last one at the end of the strip, which would then win.
        if (entry.intersectionRatio >= VISIBLE_RATIO) visible.add(i);
        else visible.delete(i);
      }
      opts.onVisible?.(visible);
      if (target === null) {
        report(true);
        return;
      }
      if (visible.has(target)) {
        // Arrived: report once the motion has stopped, not on first contact.
        window.clearTimeout(settleTimer);
        settleTimer = window.setTimeout(endTarget, SETTLE_MS);
      }
    },
    { root: track, threshold: THRESHOLD },
  );
  for (const s of slides) observer.observe(s);

  const onScrollEnd = (): void => endTarget();
  track.addEventListener("scrollend", onScrollEnd);

  // Start where asked before the observer's first report, which would
  // otherwise announce whatever the scroller happened to show (slide 0
  // after a switch from the fading layout) and lose the reader's place.
  if (initial > 0) {
    current = initial;
    track.scrollTo({ left: positionOf(initial), behavior: "instant" });
  }

  /** Scroll position that rests slide `index` where `align` puts it. */
  function positionOf(index: number): number {
    const slide = slides[index];
    if (!slide) return track.scrollLeft;
    const box = track.getBoundingClientRect();
    const rect = slide.getBoundingClientRect();
    const rtl = isRtl(track);
    let delta: number;
    if (align === "center") {
      delta = rect.left + rect.width / 2 - (box.left + box.width / 2);
    } else {
      delta = rtl ? rect.right - box.right : rect.left - box.left;
    }
    return track.scrollLeft + delta;
  }

  return {
    goTo(index, instant = false) {
      const slide = slides[index];
      if (!slide) return;
      if (instant || opts.reducedMotion()) {
        target = null;
        track.scrollTo({ left: positionOf(index), behavior: "instant" });
        // Report from the real position once layout has settled.
        window.clearTimeout(instantTimer);
        instantTimer = window.setTimeout(() => report(false), 0);
        return;
      }
      target = index;
      window.clearTimeout(maxTimer);
      maxTimer = window.setTimeout(endTarget, SETTLE_MAX_MS);
      track.scrollTo({ left: positionOf(index), behavior: "smooth" });
    },
    pages() {
      const first = slides[0];
      if (!first) return 0;
      const trackWidth = track.clientWidth;
      const slideWidth = first.getBoundingClientRect().width;
      if (!trackWidth || !slideWidth) return slides.length;
      const gap =
        Number.parseFloat(getComputedStyle(track).columnGap || "0") || 0;
      const together = Math.max(
        1,
        Math.floor((trackWidth + gap) / (slideWidth + gap) + 0.01),
      );
      return align === "center"
        ? slides.length
        : Math.max(1, slides.length - together + 1);
    },
    destroy() {
      observer.disconnect();
      track.removeEventListener("scrollend", onScrollEnd);
      window.clearTimeout(settleTimer);
      window.clearTimeout(maxTimer);
      window.clearTimeout(instantTimer);
    },
  };
}
