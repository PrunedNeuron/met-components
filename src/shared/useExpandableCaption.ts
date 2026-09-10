import { useCallback, useEffect, useLayoutEffect, useState } from "react";

/**
 * Detects whether a lightbox caption's content is actually being cut off
 * by its own height cap (--met-lightbox-caption-cap, set by
 * shared/useLightboxCaptionHeight.ts) - used to decide whether to show the
 * "there's more below, scroll to see it" hint (Lightbox.tsx) at all. A
 * short caption that comfortably fits never shows that hint.
 *
 * Formerly also drove a "Show more"/"Show less" toggle with a separate
 * clamped-preview vs. full-height state - removed (a direct, explicit
 * ask): the caption box is now ALWAYS the same size, ALWAYS scrollable
 * when its content doesn't fit, with no click needed to reveal the rest -
 * reported directly that the toggle produced only a minimal visual change
 * (the box was already sized the same either way, by the eighth-through-
 * fourteenth rounds' own history - see PROJECT_PLAN.md), so a click that
 * barely changes anything wasn't earning its place as a required step.
 * Since the box's own height genuinely never changes now, this hook's
 * truncation check is simply ALWAYS valid - unlike the old version, there
 * is no separate "expanded" state where clientHeight would grow to match
 * scrollHeight and make the comparison meaningless, so nothing here needs
 * to special-case around one anymore.
 *
 * `contentRef` is a CALLBACK ref (backed by state), not a plain useRef -
 * the caption content div only exists in the DOM while the lightbox is
 * actually open (it's inside a conditionally-rendered block), so a plain
 * ref's .current would be null the first time any effect runs (component
 * mount, lightbox still closed) and would never re-run once the lightbox
 * actually opens, since `html` doesn't change at that point. Same bug,
 * same fix, as useLightboxZoom's viewportRef - confirmed empirically here
 * too: an earlier plain-useRef version silently never measured anything
 * at all, in any real-browser test.
 */
export function useExpandableCaption(html: string) {
  const [isTruncated, setIsTruncated] = useState(false);
  const [contentEl, setContentEl] = useState<HTMLDivElement | null>(null);
  const contentRef = useCallback((node: HTMLDivElement | null) => {
    setContentEl(node);
  }, []);

  // biome-ignore lint/correctness/useExhaustiveDependencies: html is an intentional trigger dependency, not read inside the effect body - re-measure whenever the content itself changes, not just when contentEl does.
  useLayoutEffect(() => {
    if (!contentEl) return;
    setIsTruncated(contentEl.scrollHeight - contentEl.clientHeight > 1);
  }, [html, contentEl]);

  // Re-measures whenever this element's own rendered WIDTH changes, not
  // just when html does - a real, confirmed bug, the same root cause
  // already documented (and fixed, for the image itself) in
  // shared/useLightboxZoom.ts: for a height-constrained image, the
  // lightbox figure's CSS Grid box initially renders at the browser's
  // max-content fallback width (the image's own natural, often much
  // WIDER, intrinsic width) before that same file's ResizeObserver
  // corrects it down to the image's actual, narrower rendered width a
  // moment later. This caption sits in that same width-changing box (via
  // .met-fill-width) - the layout effect above can and does run against
  // the WIDE, transient initial layout, measuring "fits!" for text that
  // wraps into far fewer lines at that width than it will once the
  // figure narrows - after which nothing re-measured it, permanently
  // stuck on that now-stale reading. Confirmed via Playwright: a caption
  // long enough to genuinely overflow its final, narrower column never
  // showed "there's more" at all. ResizeObserver's own first callback
  // fires with the CURRENT size immediately upon observe() (asynchronously,
  // unlike the synchronous layout effect above), so this doesn't replace
  // that effect - it's what catches every width change AFTER the point
  // that one already ran.
  //
  // Observes BOTH contentEl itself AND its first child - two different,
  // both real, confirmed ways this measurement can go stale, each caught
  // by only one of the two.
  //
  // Observing contentEl's own first child matters because contentEl is
  // the CLAMPED element (figure-base.css's .met-lightbox-caption-body
  // gives it a max-height, always, now) - clamped, its own border-box size
  // stays CONSTANT regardless of how its content reflows internally (a
  // caption's math finishing an async MathJax/KaTeX render, swapping a
  // fallback font for the real one, can change scrollHeight without
  // changing the already-clamped clientHeight at all) - so a
  // ResizeObserver watching ONLY contentEl never fires again once clamped,
  // leaving this hook stuck on a STALE scrollHeight from before that
  // reflow. The child RichCaption renders (an inline <span>, unclamped by
  // anything) has no such ceiling - its own rendered size keeps reflecting
  // the content's real, current natural height even while visually
  // clipped by the parent's overflow:hidden/auto, so observing IT catches
  // exactly the reflows that observing the clamped parent misses.
  //
  // Observing contentEl itself ALSO still matters, separately - a real,
  // confirmed bug found from a direct report (a caption that visibly
  // overflowed its own clamp, scrollHeight genuinely greater than
  // clientHeight, still rendered with no "there's more" hint at all):
  // useLightboxCaptionHeight's own effect (a plain useEffect, which React
  // always runs AFTER every useLayoutEffect in the same commit - including
  // the one above, in this file, that does the FIRST truncation check)
  // sets the actual `--met-lightbox-caption-cap` CSS custom property this
  // element's max-height is defined in terms of (figure-base.css) -
  // meaning the very first truncation check above always runs against
  // whatever the CSS-only calc() fallback happens to produce, not yet the
  // real JS-computed cap. Once that cap is set (or later changes - a
  // window resize, a differently-sized image on gallery navigation),
  // contentEl's OWN clientHeight genuinely changes as a direct result,
  // which observing only the unclamped child would never notice (the
  // child's own natural size didn't change - only how much of it the
  // ANCESTOR now clips did). ResizeObserver firing on contentEl itself is
  // exactly what's needed to catch that.
  useEffect(() => {
    if (!contentEl) return;
    const recompute = () => {
      setIsTruncated(contentEl.scrollHeight - contentEl.clientHeight > 1);
    };
    const observer = new ResizeObserver(recompute);
    observer.observe(contentEl);
    if (contentEl.firstElementChild)
      observer.observe(contentEl.firstElementChild);
    return () => observer.disconnect();
  }, [contentEl]);

  return {
    isTruncated,
    contentRef,
  };
}
