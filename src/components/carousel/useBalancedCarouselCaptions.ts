import { type RefObject, useEffect } from "react";
import { CAROUSEL_INTERMEDIATE_MAX_WIDTH } from "./carouselResponsiveTiers";

const CAPTION_SELECTOR = ".met-carousel__caption";
const TEXT_SELECTOR = "h3, p";
const CTA_SELECTOR = ".met-carousel__cta";
/** Mirrors `carousel_glass.txt`'s own `--cap-shrink-buffer` custom property (Carousel.css's `:host` block). */
const SHRINK_BUFFER_PROPERTY = "--met-carousel-cap-shrink-buffer";
/**
 * The most lines the balanced-width target ever re-wraps content into,
 * regardless of how many lines it naturally took at the caption's own
 * `max-width`. At true desktop widths (~1000px+ container) the golden
 * design's own content already wraps to <=2 lines on its own, so this
 * cap changes nothing there; at narrower Wide-tier ("tablet") widths,
 * where the same `max-width` percentage yields a much narrower box, the
 * unbounded version of this algorithm would balance across 3+ natural
 * lines, producing a tall, narrow card that eats into the image/faces
 * below it - capping the DIVISOR at 2 instead makes the computed target
 * width wider (not narrower) at those sizes, trading "as compact as
 * possible" for "short enough not to obstruct the photo," which is what
 * this tier actually needs. The CSS `max-width` this is still bounded by
 * (`.met-carousel__caption`'s own `min(85%, calc(100% - 48px))`) means an
 * unusually long caption can still wrap past 2 lines in practice - this
 * only changes the WIDTH TARGET this algorithm aims for, never truncates
 * or hides content.
 */
const MAX_BALANCED_LINES = 2;

/**
 * Ported from `carousel_glass.txt`'s own `fitCaptionsToBalancedText()` -
 * the legacy carousel's real caption-sizing behavior (NOT an invented
 * expandable-caption interaction - see this component's own removal of
 * that in a prior, incorrect pass). A caption's default `width: fit-
 * content` already hugs single-line text; multi-line text needs an
 * explicit width or it stays as wide as its longest line ever gets
 * reflowed to, which reads as an unbalanced, ragged block. This shrinks
 * a multi-line caption to roughly its own "ideal" width instead - the
 * same content re-wrapped across however many lines it naturally takes
 * (capped at `MAX_BALANCED_LINES` above) as evenly as possible
 * (`maxContent / targetLines`), plus a small buffer for the reflow's own
 * imprecision, never narrower than its CTA button.
 *
 * Operates on `root`'s single, persistent `.met-carousel__caption`
 * overlay (Carousel.tsx's own `CarouselCaption`) - there is only ever one
 * per Carousel instance now (its CONTENT swaps on every slide change,
 * rather than one caption living inside every `.swiper-slide` - see
 * Carousel.css's own header comment on that split), so this measures and
 * resizes that one element rather than iterating a collection. Scoped to
 * `root` (this Carousel instance's own shadow tree) - never
 * `document.querySelector`, unlike the legacy page-global version, since
 * multiple `<met-carousel>` instances must never measure/resize each
 * other's captions.
 *
 * Only the WIDE tier's centered glass pill wants an explicit balanced
 * width at all - Carousel.css's own Intermediate/Narrow `@container`
 * rules size the caption with plain CSS (`width: auto`/`inset-inline: 0`
 * or normal document flow), and a JS-set inline `width` would fight that
 * unconditionally (an inline style always outranks a stylesheet rule,
 * container query or not). So below the Intermediate cut this bails
 * immediately after the reset, leaving `caption.style.width` unset for
 * CSS alone to govern.
 */
export function fitCaptionsToBalancedText(root: ParentNode): void {
  const caption = root.querySelector<HTMLElement>(CAPTION_SELECTOR);
  if (!caption) return;

  // Reset first - a previous run's own explicit width must never bias
  // this run's own "how many lines does this content naturally take"
  // measurement below, and must never linger once a resize has left the
  // Wide tier (the guard below returns before setting a new width).
  caption.style.width = "";

  // `root` is Carousel.tsx's own `frameRef` (`.met-carousel__frame`) -
  // exactly the box Carousel.css's `@container met-carousel` rules key
  // off, so this reads the same effective width those rules do. In
  // jsdom (this module's own unit tests) `getBoundingClientRect()`
  // always reports a zero-width rect, so `width > 0` never holds there -
  // this guard is a real no-op under test, by construction.
  if (root instanceof HTMLElement) {
    const width = root.getBoundingClientRect().width;
    if (width > 0 && width <= CAROUSEL_INTERMEDIATE_MAX_WIDTH) return;
  }

  const textEls = Array.from(
    caption.querySelectorAll<HTMLElement>(TEXT_SELECTOR),
  );
  let maxLines = 0;
  for (const el of textEls) {
    const lineHeight = Number.parseFloat(getComputedStyle(el).lineHeight);
    if (!lineHeight) continue;
    const lines = Math.round(el.getBoundingClientRect().height / lineHeight);
    if (lines > maxLines) maxLines = lines;
  }
  // Text that already fits on one line keeps its default
  // `width: fit-content` - nothing to balance.
  if (maxLines <= 1) return;

  // Force single-line measurement of each text node's own natural
  // (unwrapped) width - `scrollWidth` below only reports the content's
  // real rendered width when it isn't already being wrapped.
  for (const el of textEls) el.style.whiteSpace = "nowrap";
  let maxContent = 0;
  for (const el of textEls) {
    if (el.scrollWidth > maxContent) maxContent = el.scrollWidth;
  }
  for (const el of textEls) el.style.whiteSpace = "";
  if (!maxContent) return;

  const cta = caption.querySelector<HTMLElement>(CTA_SELECTOR);
  const ctaWidth = cta ? cta.getBoundingClientRect().width : 0;
  const style = getComputedStyle(caption);
  const buffer =
    Number.parseFloat(style.getPropertyValue(SHRINK_BUFFER_PROPERTY)) || 0;
  const paddingH =
    Number.parseFloat(style.paddingLeft) +
    Number.parseFloat(style.paddingRight);
  const targetLines = Math.min(maxLines, MAX_BALANCED_LINES);
  const contentWidth = Math.max(maxContent / targetLines + buffer, ctaWidth);
  caption.style.width = `${Math.ceil(contentWidth + paddingH)}px`;
}

/**
 * Schedules `fitCaptionsToBalancedText` - once on mount/whenever
 * `rebuildSignal` changes, again whenever this Carousel's own viewport is
 * resized, and once more after web fonts finish loading (a caption
 * measured against a fallback font's own metrics before the real font
 * swaps in can end up the wrong width). `rebuildSignal` must change on
 * both slide-content edits AND on every active-slide change now - the
 * one caption element's own text swaps on every navigation (see
 * Carousel.css's own header comment), so it needs re-measuring exactly
 * as often as its content does, not only when a slide's own authored
 * content is edited.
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
