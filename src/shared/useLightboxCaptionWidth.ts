import { useEffect } from "react";

// Matches the on-page figure's own --met-caption-min-width default
// (20rem/320px, shared/frameStyleVars.ts) so a tiny image doesn't force a
// full-sentence caption into an unreadably narrow column. Only ever raises
// the width above what the image measured at, and the caption's own
// max-width:100% still caps the result at the stage's real available room.
const MIN_CAPTION_WIDTH_PX = 320;

/**
 * Keeps the lightbox caption's rendered width matched to the image's own
 * rendered width, via ResizeObserver, so a wide figure's caption never
 * reads narrower than the image above it.
 *
 * Writes onto the caption element, deliberately never onto an ancestor
 * shared with the image: the caption is a plain flex sibling of the
 * image's viewport (see Figure.css/FigureGrid.css's `__lightbox-stage`),
 * so there's no path for a written caption width to feed back into what
 * gets measured next time. An earlier version wrote the image's measured
 * width onto their shared ancestor instead, which could only ratchet the
 * frame narrower on each pass - a real "lightbox stuck small after a
 * resize" bug this structure avoids by construction.
 *
 * Takes `captionEl` as a plain argument rather than owning its own ref:
 * `useLightboxCaptionHeight` needs the same element, so Lightbox.tsx owns
 * one callback ref for it and passes the node into both hooks.
 */
export function useLightboxCaptionWidth(
  imgEl: HTMLImageElement | null,
  captionEl: HTMLElement | null,
) {
  useEffect(() => {
    if (!imgEl || !captionEl) return;

    const apply = () => {
      // offsetWidth (a layout measurement), not getBoundingClientRect() -
      // the stage's entrance animation scales an ancestor of this image
      // via CSS transform, and getBoundingClientRect() would report that
      // transient painted size instead of the image's real layout size.
      const width = imgEl.offsetWidth;
      if (width > 0) {
        captionEl.style.width = `${Math.max(width, MIN_CAPTION_WIDTH_PX)}px`;
      }
    };
    // Runs once immediately, not just on the observer's first (async)
    // callback, so a freshly mounted caption is sized correctly on paint.
    apply();

    const observer = new ResizeObserver(apply);
    observer.observe(imgEl);
    return () => {
      observer.disconnect();
      captionEl.style.width = "";
    };
  }, [imgEl, captionEl]);
}
