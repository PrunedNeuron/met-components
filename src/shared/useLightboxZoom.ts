import type { CSSProperties, PointerEvent as ReactPointerEvent } from "react";
import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
} from "react";

const ZOOM_SENSITIVITY = 0.0022;
const DEFAULT_MAX_ZOOM = 4;

/**
 * Mousewheel-zoom + drag-to-pan for a lightbox image. Opt-in (see the
 * `enabled` param) - every caller passes their own zoomPan prop, off by
 * default, matching this project's "nothing new is active unless
 * explicitly asked for" convention.
 *
 * Design, matching the plan worked out before this was implemented:
 * - Panning uses NATIVE browser scrolling (a real scrollable viewport
 *   div, `viewportRef`) rather than hand-rolled `transform: translate()`
 *   with manually-clamped pan math - native scroll clamping is inherently
 *   correct (can never pan past the content's edge) and far lower-risk
 *   than reimplementing that math.
 * - Zoom changes the image's actual LAYOUT size (explicit pixel
 *   width/height), not `transform: scale()` - a transform doesn't affect
 *   a parent's scrollable content size, so the viewport would have
 *   nothing to scroll. The image's rendered "fit" size (its on-screen
 *   size at zoom=1, before any zoom-driven override) is captured once
 *   the first time zoom increases past 1, then width/height are set to
 *   that base size times the current zoom level.
 * - The wheel listener is attached natively via a ref + useEffect with
 *   `{ passive: false }`, not React's JSX onWheel - React defaults wheel
 *   listeners to passive for scroll-performance reasons, which silently
 *   prevents `preventDefault()` from having any effect (a real,
 *   documented React gotcha, not a hypothetical).
 */
export function useLightboxZoom(enabled: boolean, maxZoom = DEFAULT_MAX_ZOOM) {
  const [zoom, setZoom] = useState(1);
  const imgRef = useRef<HTMLImageElement>(null);
  const baseSizeRef = useRef<{ width: number; height: number } | null>(null);
  const draggingRef = useRef(false);
  const lastPointerRef = useRef<{ x: number; y: number } | null>(null);

  // The viewport <div> only exists while the lightbox is open (it lives
  // inside a conditionally-rendered block in both Figure and FigureGrid).
  // A plain useRef's .current would be null the first time any effect
  // keyed on [enabled, maxZoom] runs (component mount, lightbox still
  // closed), and that effect would never re-run once the lightbox
  // actually opens and the div is created, since neither `enabled` nor
  // `maxZoom` change at that point - the wheel listener would silently
  // never attach. A callback ref (backed by state, so effects can depend
  // on the actual node) instead re-fires exactly when the node
  // mounts/unmounts, which is the real signal needed here. Confirmed this
  // was a genuine bug, not a hypothetical one: an earlier version parsed
  // the zoomPan prop correctly (verified directly), but the wheel handler
  // never fired at all in real-browser Playwright testing until this fix.
  const [viewportEl, setViewportEl] = useState<HTMLDivElement | null>(null);
  const viewportRef = useCallback((node: HTMLDivElement | null) => {
    setViewportEl(node);
  }, []);

  const isZoomed = enabled && zoom > 1;

  const reset = useCallback(() => {
    setZoom(1);
    baseSizeRef.current = null;
  }, []);

  // Capture the image's natural "fit" size the first time zoom exceeds
  // 1 - this has to happen BEFORE any zoom-driven inline width/height is
  // applied, since after that the element's own size reflects the zoom,
  // not its original fit size.
  useLayoutEffect(() => {
    if (!enabled) return;
    if (zoom > 1 && !baseSizeRef.current && imgRef.current) {
      baseSizeRef.current = {
        width: imgRef.current.offsetWidth,
        height: imgRef.current.offsetHeight,
      };
      // Center the initial view on the point that was just zoomed into,
      // rather than leaving the scroll position at the top-left corner -
      // deferred to the next frame so the browser has applied the new
      // width/height (via imgStyle below) and scrollWidth/scrollHeight
      // reflect the zoomed size by the time this reads them.
      requestAnimationFrame(() => {
        if (!viewportEl) return;
        viewportEl.scrollLeft =
          (viewportEl.scrollWidth - viewportEl.clientWidth) / 2;
        viewportEl.scrollTop =
          (viewportEl.scrollHeight - viewportEl.clientHeight) / 2;
      });
    }
    if (zoom === 1) {
      baseSizeRef.current = null;
    }
  }, [zoom, enabled, viewportEl]);

  useEffect(() => {
    if (!enabled || !viewportEl) return;
    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      setZoom((z) =>
        Math.min(maxZoom, Math.max(1, z - e.deltaY * ZOOM_SENSITIVITY)),
      );
    };
    viewportEl.addEventListener("wheel", onWheel, { passive: false });
    return () => viewportEl.removeEventListener("wheel", onWheel);
  }, [enabled, maxZoom, viewportEl]);

  const onPointerDown = useCallback(
    (e: ReactPointerEvent<HTMLDivElement>) => {
      if (!isZoomed) return;
      draggingRef.current = true;
      lastPointerRef.current = { x: e.clientX, y: e.clientY };
      e.currentTarget.setPointerCapture(e.pointerId);
    },
    [isZoomed],
  );
  const onPointerMove = useCallback(
    (e: ReactPointerEvent<HTMLDivElement>) => {
      if (!draggingRef.current || !viewportEl || !lastPointerRef.current)
        return;
      const dx = e.clientX - lastPointerRef.current.x;
      const dy = e.clientY - lastPointerRef.current.y;
      lastPointerRef.current = { x: e.clientX, y: e.clientY };
      viewportEl.scrollLeft -= dx;
      viewportEl.scrollTop -= dy;
    },
    [viewportEl],
  );
  const onPointerUp = useCallback(() => {
    draggingRef.current = false;
    lastPointerRef.current = null;
  }, []);

  const imgStyle: CSSProperties =
    enabled && zoom > 1 && baseSizeRef.current
      ? {
          width: `${baseSizeRef.current.width * zoom}px`,
          height: `${baseSizeRef.current.height * zoom}px`,
          // Overrides the default lightbox-img max-width/max-height -
          // those exist to fit the image within the viewport at zoom=1,
          // and would otherwise silently re-clamp the explicit zoomed
          // size right back down to the same fit size.
          maxWidth: "none",
          maxHeight: "none",
        }
      : {};

  return {
    zoom,
    isZoomed,
    imgRef,
    viewportRef,
    imgStyle,
    reset,
    onPointerDown,
    onPointerMove,
    onPointerUp,
  };
}
