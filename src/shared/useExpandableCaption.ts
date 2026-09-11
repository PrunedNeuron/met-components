import { useCallback, useEffect, useLayoutEffect, useState } from "react";

/**
 * Detects whether a lightbox caption's content is actually cut off by its
 * height cap (`--met-lightbox-caption-cap`, set by
 * `useLightboxCaptionHeight`) - used to decide whether Lightbox.tsx shows
 * its "scroll for more" hint at all. The caption box is always the same
 * size and always scrollable when it overflows; there's no separate
 * expand/collapse state, so this truncation check is always valid.
 *
 * `contentRef` is a callback ref (backed by state), not a plain `useRef`:
 * the caption content div only exists while the lightbox is open, so a
 * plain ref would read null on mount and never update once it opens.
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

  // Re-measures on later width/content changes the layout effect above
  // can miss - a stage that initially renders at a wider fallback width
  // before narrowing to the image's real size, or async math finishing a
  // render after mount. Observes both contentEl (clamped by max-height,
  // so its own box size changes only when the cap itself changes) and its
  // first child (RichCaption's unclamped span, whose natural size tracks
  // content reflows the clamped parent's box doesn't reflect).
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
