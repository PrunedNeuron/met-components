import { useCallback, useEffect, useLayoutEffect, useState } from "react";

/**
 * Drives a "Show more"/"Show less" toggle for a lightbox caption that
 * might be too long to comfortably show all at once. The caption content
 * is clamped to a short preview height (via the .met-lightbox-caption--preview
 * CSS class, applied by the caller) until expanded; this hook just tracks
 * whether that clamp is ACTUALLY cutting anything off (so the toggle only
 * ever appears when it's needed - a short caption never shows a
 * no-op "Show more" button) and whether the user has expanded it.
 *
 * Measuring scrollHeight vs clientHeight only makes sense while the
 * content is in its clamped (preview) state - once expanded, clientHeight
 * grows to match scrollHeight and the comparison would always read as
 * "not truncated", which is why `isTruncated` is only ever recomputed
 * while NOT expanded, and otherwise just keeps whatever it last measured.
 *
 * `contentRef` is a CALLBACK ref (backed by state), not a plain useRef -
 * the caption content div only exists in the DOM while the lightbox is
 * actually open (it's inside a conditionally-rendered block), so a plain
 * ref's .current would be null the first time any effect runs (component
 * mount, lightbox still closed) and would never re-run once the lightbox
 * actually opens, since neither `html` nor `expanded` change at that
 * point. Same bug, same fix, as useLightboxZoom's viewportRef - confirmed
 * empirically here too: an earlier plain-useRef version silently never
 * measured anything at all, in any real-browser test.
 */
export function useExpandableCaption(html: string) {
  const [expanded, setExpanded] = useState(false);
  const [isTruncated, setIsTruncated] = useState(false);
  const [contentEl, setContentEl] = useState<HTMLDivElement | null>(null);
  const contentRef = useCallback((node: HTMLDivElement | null) => {
    setContentEl(node);
  }, []);

  // biome-ignore lint/correctness/useExhaustiveDependencies: html is an intentional trigger dependency, not read inside the effect body - new caption content should always collapse back to the preview state, which is exactly what this dependency achieves.
  useEffect(() => {
    setExpanded(false);
  }, [html]);

  // biome-ignore lint/correctness/useExhaustiveDependencies: html is an intentional trigger dependency here too, for the same reason as above - re-measure whenever the content changes, not just when `expanded`/`contentEl` change.
  useLayoutEffect(() => {
    if (expanded || !contentEl) return;
    setIsTruncated(contentEl.scrollHeight - contentEl.clientHeight > 1);
  }, [html, expanded, contentEl]);

  // Re-measures whenever this element's own rendered WIDTH changes, not
  // just when html/expanded do - a real, confirmed bug, the same root
  // cause already documented (and fixed, for the image itself) in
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
  // showed "Show more" at all. ResizeObserver's own first callback fires
  // with the CURRENT size immediately upon observe() (asynchronously,
  // unlike the synchronous layout effect above), so this doesn't replace
  // that effect - it's what catches every width change AFTER the point
  // that one already ran.
  useEffect(() => {
    if (expanded || !contentEl) return;
    const observer = new ResizeObserver(() => {
      setIsTruncated(contentEl.scrollHeight - contentEl.clientHeight > 1);
    });
    observer.observe(contentEl);
    return () => observer.disconnect();
  }, [expanded, contentEl]);

  // Matches useLightboxZoom's own reset() - both its identity (useCallback,
  // for a stable reference an effect can safely depend on) and its
  // purpose: called from the SAME "lightbox just closed" effect in
  // Lightbox.tsx so a reopened lightbox always starts back in the
  // collapsed "Show more" preview state, never still expanded from a
  // previous viewing. This hook's internal state would otherwise persist
  // indefinitely across opens/closes of the SAME image: Lightbox.tsx only
  // ever conditionally returns null from its own render when closed, it
  // never actually unmounts (its parent - Figure.tsx/FigureGrid.tsx -
  // always renders <Lightbox> unconditionally), so React never gives this
  // hook a fresh instance the way a real unmount/remount would - a real,
  // previously-shipping bug, confirmed via Playwright: closing an
  // expanded caption and reopening the exact same figure showed it still
  // expanded.
  const reset = useCallback(() => setExpanded(false), []);

  return {
    expanded,
    toggle: () => setExpanded((e) => !e),
    reset,
    isTruncated,
    contentRef,
  };
}
