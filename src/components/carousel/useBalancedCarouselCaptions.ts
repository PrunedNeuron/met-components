import { type RefObject, useEffect } from "react";

const CAPTION_SELECTOR = ".met-carousel__caption";
const TEXT_SELECTOR = "h3, p";
const CTA_SELECTOR = ".met-carousel__cta";
/** Mirrors `carousel_glass.txt`'s own `--cap-shrink-buffer` custom property (Carousel.css's `:host` block). */
const SHRINK_BUFFER_PROPERTY = "--met-carousel-cap-shrink-buffer";

/**
 * Ported from `carousel_glass.txt`'s own `fitCaptionsToBalancedText()` -
 * the legacy carousel's real caption-sizing behavior (NOT an invented
 * expandable-caption interaction - see this component's own removal of
 * that in a prior, incorrect pass). A caption's default `width: fit-
 * content` already hugs single-line text; multi-line text needs an
 * explicit width or it stays as wide as its longest line ever gets
 * reflowed to, which reads as an unbalanced, ragged block. This shrinks
 * a multi-line caption to roughly its own "ideal" width instead - the
 * same content re-wrapped across `maxLines` lines as evenly as possible
 * (`maxContent / maxLines`), plus a small buffer for the reflow's own
 * imprecision, never narrower than its CTA button.
 *
 * Scoped to `root` (this Carousel instance's own shadow tree) - never
 * `document.querySelectorAll`, unlike the legacy page-global version,
 * since multiple `<met-carousel>` instances must never measure/resize
 * each other's captions.
 */
export function fitCaptionsToBalancedText(root: ParentNode): void {
  const captions = Array.from(
    root.querySelectorAll<HTMLElement>(CAPTION_SELECTOR),
  );
  if (captions.length === 0) return;

  // Reset first - a previous run's own explicit width must never bias
  // this run's own "how many lines does this content naturally take"
  // measurement below.
  for (const caption of captions) caption.style.width = "";

  const withLineCounts = captions.map((caption) => {
    let maxLines = 0;
    for (const el of caption.querySelectorAll<HTMLElement>(TEXT_SELECTOR)) {
      const lineHeight = Number.parseFloat(getComputedStyle(el).lineHeight);
      if (!lineHeight) continue;
      const lines = Math.round(el.getBoundingClientRect().height / lineHeight);
      if (lines > maxLines) maxLines = lines;
    }
    return { caption, maxLines };
  });

  // Force single-line measurement of each text node's own natural
  // (unwrapped) width - `scrollWidth` below only reports the content's
  // real rendered width when it isn't already being wrapped.
  const textEls = captions.flatMap((caption) =>
    Array.from(caption.querySelectorAll<HTMLElement>(TEXT_SELECTOR)),
  );
  for (const el of textEls) el.style.whiteSpace = "nowrap";

  const measured = withLineCounts.map(({ caption, maxLines }) => {
    let maxContent = 0;
    for (const el of caption.querySelectorAll<HTMLElement>(TEXT_SELECTOR)) {
      if (el.scrollWidth > maxContent) maxContent = el.scrollWidth;
    }
    const cta = caption.querySelector<HTMLElement>(CTA_SELECTOR);
    const ctaWidth = cta ? cta.getBoundingClientRect().width : 0;
    return { caption, maxLines, maxContent, ctaWidth };
  });

  for (const el of textEls) el.style.whiteSpace = "";

  for (const { caption, maxLines, maxContent, ctaWidth } of measured) {
    // A caption whose text already fits on one line keeps its default
    // `width: fit-content` - nothing to balance.
    if (maxLines <= 1 || !maxContent) continue;
    const style = getComputedStyle(caption);
    const buffer =
      Number.parseFloat(style.getPropertyValue(SHRINK_BUFFER_PROPERTY)) || 0;
    const paddingH =
      Number.parseFloat(style.paddingLeft) +
      Number.parseFloat(style.paddingRight);
    const contentWidth = Math.max(maxContent / maxLines + buffer, ctaWidth);
    caption.style.width = `${Math.ceil(contentWidth + paddingH)}px`;
  }
}

/**
 * Schedules `fitCaptionsToBalancedText` - once on mount/whenever slide
 * content actually changes (`rebuildSignal`), again whenever this
 * Carousel's own viewport is resized, and once more after web fonts
 * finish loading (a caption measured against a fallback font's own
 * metrics before the real font swaps in can end up the wrong width).
 *
 * `ResizeObserver` (not the legacy `window.addEventListener("resize",
 * ...)`) - scoped to this instance's own viewport, not every resize on
 * the page, and fires on ANY layout-affecting size change (a sidebar
 * appearing, a container query breakpoint), not only the window itself.
 * `requestAnimationFrame` (not the legacy `setTimeout(fn, 150)`) batches
 * a burst of resize notifications into a single measurement pass aligned
 * with the browser's own next paint, rather than debouncing against an
 * arbitrary wall-clock delay.
 */
export function useBalancedCarouselCaptions(
  rootRef: RefObject<HTMLElement | null>,
  rebuildSignal: unknown,
): void {
  // biome-ignore lint/correctness/useExhaustiveDependencies: rootRef is a stable ref object (its .current mutates, the object itself never does) - only rebuildSignal is a real reactive dependency here.
  useEffect(() => {
    if (!rootRef.current) return;
    // Rebound to a non-null-typed binding, read by the nested
    // `requestAnimationFrame` callback below - TS's control-flow
    // narrowing of the guard above doesn't persist into a nested
    // function declaration's own body (see CarouselSlideView.ts's
    // identical comment on this same TS limitation).
    const root: HTMLElement = rootRef.current;

    let rafId: number | null = null;
    let disposed = false;
    function schedule(): void {
      if (rafId !== null) return;
      rafId = requestAnimationFrame(() => {
        rafId = null;
        if (!disposed) fitCaptionsToBalancedText(root);
      });
    }

    schedule();
    const resizeObserver = new ResizeObserver(schedule);
    resizeObserver.observe(root);
    document.fonts?.ready.then(() => {
      if (!disposed) schedule();
    });

    return () => {
      disposed = true;
      resizeObserver.disconnect();
      if (rafId !== null) cancelAnimationFrame(rafId);
    };
  }, [rebuildSignal]);
}
