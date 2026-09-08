import { useCallback, useEffect, useState } from "react";

// A floor under how narrow the caption is ever allowed to match the
// image - matches the on-page figure's own --met-caption-min-width
// default (20rem/320px, see shared/frameStyleVars.ts) so a tiny image (an
// icon, a small logo) doesn't force a full-sentence caption into an
// unreadably narrow, tall column of wrapped text. Only ever raises the
// width above what the image itself measured at; never lowers it below
// that, and the caption's own CSS max-width:100% (figure-base.css) still
// caps the result at whatever room the stage actually has, so this can
// never push the caption wider than its container either.
const MIN_CAPTION_WIDTH_PX = 320;

/**
 * Keeps the lightbox caption's rendered WIDTH matched to the image's own
 * rendered width - a real, reported requirement: a caption that's
 * independently capped to its own "comfortable reading width" (an
 * earlier version of this component did this deliberately, decoupling
 * the two on purpose) reads as visibly broken for a wide figure, where
 * the caption ends up noticeably narrower than the image sitting right
 * above it - "the caption doesn't match the figure width" was reported
 * directly as a regression.
 *
 * This measures the image directly (via ResizeObserver, so it tracks
 * every later change too - a window resize, a devtools panel opening or
 * closing, anything) and writes the result onto the CAPTION element as
 * an inline `width` - deliberately NOT onto any ANCESTOR the image
 * itself is also inside of. That distinction is what makes this safe
 * from the exact bug an earlier version of this sync had: that older
 * approach wrote the image's measured width onto the shared frame
 * element wrapping BOTH the image and the caption, which meant the
 * image's own available render width was itself bounded by that same
 * written value on its next layout pass - a real, confirmed "lightbox
 * gets stuck rendered smaller after a browser resize" bug, since the
 * written width could only ever ratchet down, never back up. Here, the
 * caption is a plain FLEX SIBLING of the image's viewport (see
 * Figure.css/FigureGrid.css's __lightbox-stage), never an ancestor of
 * anything the image's own sizing depends on - the data flow is
 * one-directional (image's real, CSS-only rendered size -> read here ->
 * written to the caption alone), so there is no path left for the
 * caption's width to ever feed back into what gets measured next time.
 *
 * `captionRef` is a CALLBACK ref (backed by state), matching every other
 * measurement-driven ref in this project (see useExpandableCaption's
 * contentRef, useLightboxZoom's own imgRef/viewportRef) - the caption
 * element only exists in the DOM while the lightbox is open and a
 * caption is actually present, so a plain useRef's .current would stay
 * null through the first render that could use it.
 */
export function useLightboxCaptionWidth(imgEl: HTMLImageElement | null) {
  const [captionEl, setCaptionEl] = useState<HTMLElement | null>(null);
  const captionRef = useCallback((node: HTMLElement | null) => {
    setCaptionEl(node);
  }, []);

  useEffect(() => {
    if (!imgEl || !captionEl) return;

    const apply = () => {
      // offsetWidth, not getBoundingClientRect().width - deliberately.
      // The stage's own entrance animation (met-lightbox-scale-in, see
      // Figure.css/FigureGrid.css's __lightbox-stage) animates a CSS
      // `transform: scale(...)` on an ANCESTOR of this image, and
      // getBoundingClientRect() reports the image's PAINTED size, which
      // includes that ancestor's current transform scale - a real,
      // confirmed bug: this effect's own immediate `apply()` call below
      // runs at mount time, i.e. right as that animation is just
      // starting (scale still well under 1), so getBoundingClientRect()
      // captured a snapshot ~3% too small, and nothing ever corrected it
      // afterward, because the image's LAYOUT box (unlike its paint size)
      // never actually changes size again once the animation finishes -
      // the ResizeObserver below only fires on a real layout resize, not
      // on a transform repainting the same box larger. offsetWidth is a
      // pure LAYOUT measurement, unaffected by any ancestor's transform,
      // so it reads correctly regardless of what point the entrance
      // animation happens to be at when this runs.
      const width = imgEl.offsetWidth;
      if (width > 0) {
        captionEl.style.width = `${Math.max(width, MIN_CAPTION_WIDTH_PX)}px`;
      }
    };
    // Runs once immediately - not just on the observer's own first
    // (asynchronous) callback - so a freshly mounted caption (e.g. right
    // after navigating to a different image in a gallery) is sized
    // correctly from its very first paint, rather than starting at
    // whatever the fallback CSS width says and visibly snapping a moment
    // later.
    apply();

    const observer = new ResizeObserver(apply);
    observer.observe(imgEl);
    return () => {
      observer.disconnect();
      captionEl.style.width = "";
    };
  }, [imgEl, captionEl]);

  return captionRef;
}
