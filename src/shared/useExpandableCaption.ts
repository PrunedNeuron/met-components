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

  return {
    expanded,
    toggle: () => setExpanded((e) => !e),
    isTruncated,
    contentRef,
  };
}
