import { type RefObject, useCallback, useEffect, useRef } from "react";
import { computeArrowTone } from "./navContrastSampling";

/**
 * Lightweight adaptive arrow contrast for the glass nav buttons - see
 * `navContrastSampling.ts`'s own header comment for the actual math.
 * This module owns only the WHEN/WHERE: reading the current active
 * image and both nav buttons' real rendered positions, and writing the
 * result to each button's `data-tone` attribute (Carousel.css's
 * `[data-tone="dark"]` rule is the one line that consumes it - no
 * attribute at all, the default, already renders the existing white
 * arrow unchanged, so a button never flashes an interim design while
 * this is still deciding).
 *
 * `recompute()` is exposed for the caller (Carousel.tsx) to invoke - at
 * mount (once Swiper itself exists), from Swiper's own
 * `slideChangeTransitionEnd` (the moment a navigation's cross-fade has
 * actually finished and the new active image is the one genuinely
 * behind the buttons now), and from Swiper's own `resize` event.
 * Deliberately NOT this hook's own independent `ResizeObserver`: Swiper
 * already watches its own container's size (`resizeObserver: true` by
 * default) and only emits `resize` once ITS OWN internal re-layout
 * (slide translate/position recalculation) has finished - sampling on a
 * separate, earlier observer notification raced that internal
 * recalculation in practice (confirmed directly: an active slide's
 * image briefly reported a stale, still-mid-reflow bounding rect right
 * after a real viewport resize, producing a wrong tone that then never
 * corrected itself, since nothing fired a second recompute afterward).
 * Piggybacking on Swiper's own settled signal avoids that race
 * entirely, and removes an entire second observer this component would
 * otherwise need to keep in sync with Swiper's own.
 */
export function useAdaptiveNavContrast(
  prevButtonRef: RefObject<HTMLElement | null>,
  nextButtonRef: RefObject<HTMLElement | null>,
  getActiveImage: () => HTMLImageElement | null | undefined,
): { recompute: () => void } {
  const disposedRef = useRef(false);

  useEffect(() => {
    disposedRef.current = false;
    return () => {
      disposedRef.current = true;
    };
  }, []);

  const recompute = useCallback((): void => {
    const img = getActiveImage();
    const prevButton = prevButtonRef.current;
    const nextButton = nextButtonRef.current;
    if (!img || !prevButton || !nextButton) return;
    if (!(img.complete && img.naturalWidth > 0)) {
      // Resets to the safe default (no `data-tone` at all - this hook's
      // own header comment) immediately, rather than leaving whichever
      // tone the PREVIOUS active image resolved to. Matters most for a
      // genuinely failed image: it never fires `load`, so without also
      // listening for `error` here, nothing would ever re-invoke
      // `recompute` again for this slide - the stale tone would then
      // linger indefinitely, not just until this one image finishes
      // loading.
      delete prevButton.dataset.tone;
      delete nextButton.dataset.tone;
      img.addEventListener("load", recompute, { once: true });
      img.addEventListener("error", recompute, { once: true });
      return;
    }

    const applyTones = () => {
      if (disposedRef.current) return;
      const imageRect = img.getBoundingClientRect();
      if (imageRect.width <= 0 || imageRect.height <= 0) return;

      for (const button of [prevButton, nextButton]) {
        const buttonRect = button.getBoundingClientRect();
        const tone = computeArrowTone(img, imageRect, {
          x: buttonRect.x - imageRect.x,
          y: buttonRect.y - imageRect.y,
          width: buttonRect.width,
          height: buttonRect.height,
        });
        if (tone) button.dataset.tone = tone;
        else delete button.dataset.tone;
      }
    };

    // Deferred one more animation frame past whatever triggered this
    // call (decode resolving, or the synchronous call itself) - not
    // merely "wait for decode". Confirmed directly: sampling immediately
    // after Swiper's own `resize` event still occasionally read a
    // stale, mid-reflow image position - Swiper's own internal loop
    // re-positioning after a resize can still be settling into its
    // final transform one microtask/frame after `resize` itself already
    // fired. One extra `requestAnimationFrame` (running right before
    // the browser's next real paint) reliably lands after that settles.
    const runApplyTones = () => requestAnimationFrame(applyTones);
    if (typeof img.decode === "function") {
      // `img.decode()` (not just the `complete`/`naturalWidth` check
      // above) - matches CarouselSlideView.ts's own reveal gating, and
      // is idempotent/near-instant to call again here on an already-
      // decoded image. A decode() rejection isn't this module's own
      // concern (see that file's own comment on why it isn't a real
      // failure) - sample anyway rather than leaving the default tone
      // stuck.
      img.decode().then(runApplyTones, runApplyTones);
    } else {
      runApplyTones();
    }
  }, [getActiveImage, prevButtonRef, nextButtonRef]);

  return { recompute };
}
