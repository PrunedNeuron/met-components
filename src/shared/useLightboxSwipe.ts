import { useEffect, useRef } from "react";
import { isRtl } from "./direction";

/** Minimum horizontal travel (px) for a swipe to count as navigation. */
export const SWIPE_MIN_DISTANCE_PX = 50;
/** The horizontal travel must dominate the vertical by at least this factor. */
const SWIPE_DOMINANCE = 1.5;

/**
 * Swipe-to-navigate for a gallery lightbox on touch screens: a one-finger
 * horizontal swipe across the image moves to the previous/next image, the
 * gesture every phone gallery uses. Independent of useLightboxZoom, so it
 * works whether or not zoom is enabled, and stays out of zoom's way:
 *
 * - touch only (a mouse drag or a pen stroke never navigates);
 * - one finger only (a second finger - a pinch - cancels the gesture);
 * - never while zoomed in (a drag then pans the image instead);
 * - only a clearly horizontal move: at least SWIPE_MIN_DISTANCE_PX across
 *   and SWIPE_DOMINANCE times the vertical travel, so a near-stationary
 *   tap (zoom's tap-to-zoom) or a vertical scroll is never mistaken for it.
 *
 * Follows the reading direction: in a right-to-left page, swiping toward
 * the start (rightward) goes to the next image. `onSwipe(1)` means next,
 * `onSwipe(-1)` previous.
 *
 * Pointer events need `touch-action` to leave horizontal panning to the
 * page: figure-base.css sets `pan-y pinch-zoom` on a gallery's non-zoomable
 * viewport (a zoomable one already has `touch-action: none`).
 */
export function useLightboxSwipe(
  viewportEl: HTMLElement | null,
  enabled: boolean,
  isZoomed: boolean,
  onSwipe: (direction: 1 | -1) => void,
): void {
  const isZoomedRef = useRef(isZoomed);
  isZoomedRef.current = isZoomed;
  const onSwipeRef = useRef(onSwipe);
  onSwipeRef.current = onSwipe;

  useEffect(() => {
    if (!enabled || !viewportEl) return;
    let start: { id: number; x: number; y: number } | null = null;
    const touches = new Set<number>();

    const onPointerDown = (e: PointerEvent) => {
      if (e.pointerType !== "touch") return;
      touches.add(e.pointerId);
      // A second finger makes this a pinch, never a swipe.
      start =
        touches.size === 1 && !isZoomedRef.current
          ? { id: e.pointerId, x: e.clientX, y: e.clientY }
          : null;
    };
    const onPointerUp = (e: PointerEvent) => {
      if (e.pointerType !== "touch") return;
      touches.delete(e.pointerId);
      const begun = start;
      if (!begun || begun.id !== e.pointerId) return;
      start = null;
      if (isZoomedRef.current) return;
      const dx = e.clientX - begun.x;
      const dy = e.clientY - begun.y;
      if (
        Math.abs(dx) < SWIPE_MIN_DISTANCE_PX ||
        Math.abs(dx) < SWIPE_DOMINANCE * Math.abs(dy)
      ) {
        return;
      }
      const rtl = isRtl(viewportEl);
      // Swiping toward the start of the line reveals the next image.
      onSwipeRef.current(dx < 0 !== rtl ? 1 : -1);
    };
    const onPointerCancel = (e: PointerEvent) => {
      touches.delete(e.pointerId);
      if (start?.id === e.pointerId) start = null;
    };

    viewportEl.addEventListener("pointerdown", onPointerDown);
    viewportEl.addEventListener("pointerup", onPointerUp);
    viewportEl.addEventListener("pointercancel", onPointerCancel);
    return () => {
      viewportEl.removeEventListener("pointerdown", onPointerDown);
      viewportEl.removeEventListener("pointerup", onPointerUp);
      viewportEl.removeEventListener("pointercancel", onPointerCancel);
    };
  }, [enabled, viewportEl]);
}
