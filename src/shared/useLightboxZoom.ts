import type { CSSProperties } from "react";
import { useCallback, useEffect, useRef, useState } from "react";

const ZOOM_SENSITIVITY = 0.0022;
export const DEFAULT_MAX_ZOOM = 4;
const CLICK_ZOOM_LEVEL = 2;
// Pointer movement below this (px, either axis) between down/up counts as
// a click rather than a drag - real pointer input always jitters slightly.
const CLICK_DISTANCE_THRESHOLD = 6;
// A source image smaller than this on its shorter side gets scaled up to
// it, so an icon-sized image doesn't look lost in a large dark lightbox.
const DEFAULT_MIN_DISPLAY_SIZE = 220;

/**
 * Mousewheel-zoom, click-to-zoom, and drag-to-pan for a lightbox image via
 * a CSS `transform` (never native scroll), plus a display-size floor for
 * small source images. Wired up with native `addEventListener` rather than
 * React's synthetic pointer/wheel props, which don't reliably fire in this
 * project's Shadow DOM / custom-element rendering context.
 *
 * The transform is `translate(x, y) scale(z)`: CSS scales first, then
 * translates the already-scaled result by the unscaled (x, y) - so pan
 * values here are plain on-screen pixels, not pre-divided by zoom.
 *
 * Click vs. drag: movement under `CLICK_DISTANCE_THRESHOLD` between
 * pointerdown/up is a click, which toggles zoom - resetting if already
 * zoomed, or zooming to `CLICK_ZOOM_LEVEL` anchored on the clicked point
 * (solved as a one-shot pan adjustment, not per-tick).
 */
export function useLightboxZoom(
  enabled: boolean,
  maxZoom = DEFAULT_MAX_ZOOM,
  minDisplaySize = DEFAULT_MIN_DISPLAY_SIZE,
) {
  const [zoom, setZoom] = useState(1);
  const draggingRef = useRef(false);
  const lastPointerRef = useRef<{ x: number; y: number } | null>(null);
  const downRef = useRef<{ x: number; y: number; zoom: number } | null>(null);
  // Two-finger pinch-to-zoom (touch only - mouse/pen are single-pointer by
  // nature). Every currently-down touch point, keyed by pointerId, so a
  // pinch's live distance can be recomputed on each move; a pinch baseline
  // (distance/zoom/pan at the moment the second finger landed) that the
  // live distance's ratio scales from, anchored on the two fingers'
  // midpoint via the same "solve for the unscaled anchor point, then
  // re-derive pan at the new zoom" math the click-to-zoom handler below
  // already uses for a single click point.
  const touchPointsRef = useRef<Map<number, { x: number; y: number }>>(
    new Map(),
  );
  const pinchRef = useRef<{
    startDist: number;
    startZoom: number;
    // The image-space point under the pinch's STARTING midpoint, solved
    // once when the gesture begins (not recomputed from the live
    // midpoint every move) - see the pointermove handler's own comment
    // for why recomputing it live breaks two-finger panning.
    ux: number;
    uy: number;
  } | null>(null);
  // On-screen pixel pan offset - kept in a ref and applied straight to the
  // DOM per pointer move, rather than round-tripping through React state.
  const panRef = useRef({ x: 0, y: 0 });
  const zoomRef = useRef(1);
  zoomRef.current = zoom;

  // Callback refs (backed by state), not plain useRef: the image/viewport
  // only exist in the DOM while the lightbox is open, so a plain ref would
  // read null on mount and never update once the lightbox actually opens.
  const [imgEl, setImgEl] = useState<HTMLImageElement | null>(null);
  const imgRef = useCallback((node: HTMLImageElement | null) => {
    setImgEl(node);
  }, []);
  const [viewportEl, setViewportEl] = useState<HTMLDivElement | null>(null);
  const viewportRef = useCallback((node: HTMLDivElement | null) => {
    setViewportEl(node);
  }, []);

  const isZoomed = enabled && zoom > 1;

  const applyTransform = useCallback(() => {
    if (!imgEl) return;
    imgEl.style.transform = `translate(${panRef.current.x}px, ${panRef.current.y}px) scale(${zoomRef.current})`;
  }, [imgEl]);

  const clampPan = useCallback(() => {
    if (!imgEl || !viewportEl) return;
    const z = zoomRef.current;
    // offsetWidth/Height are the unscaled layout size (transform doesn't
    // affect layout); multiplying by z gives the scaled on-screen size, so
    // the overflow against the viewport is already in the same pixel
    // space pan is tracked in - no division by z needed.
    const overflowX = Math.max(
      0,
      imgEl.offsetWidth * z - viewportEl.clientWidth,
    );
    const overflowY = Math.max(
      0,
      imgEl.offsetHeight * z - viewportEl.clientHeight,
    );
    const maxX = overflowX / 2;
    const maxY = overflowY / 2;
    panRef.current.x = Math.min(maxX, Math.max(-maxX, panRef.current.x));
    panRef.current.y = Math.min(maxY, Math.max(-maxY, panRef.current.y));
  }, [imgEl, viewportEl]);

  const reset = useCallback(() => {
    setZoom(1);
    panRef.current = { x: 0, y: 0 };
    touchPointsRef.current.clear();
    pinchRef.current = null;
    if (imgEl) imgEl.style.transform = "";
  }, [imgEl]);

  // Imperative step zoom for the +/- toolbar buttons - always anchored on
  // center, since a button press has no cursor position to anchor on.
  const zoomBy = useCallback(
    (delta: number) => {
      setZoom((z) => Math.min(maxZoom, Math.max(1, z + delta)));
    },
    [maxZoom],
  );

  // Keyboard pan (arrow keys, wired up by Lightbox.tsx while isZoomed) -
  // the non-dragging alternative WCAG 2.2 SC 2.5.7 requires for any
  // functionality that would otherwise be reachable only by dragging.
  // Drag-to-pan (the pointer handlers below) stays the primary input;
  // this is purely additive. A no-op while not actually zoomed (dx/dy
  // would just be clamped back to 0 by clampPan() anyway, since
  // overflowX/Y are 0 at zoom=1, but bailing out explicitly avoids a
  // pointless style write on every otherwise-unrelated arrow-key press).
  const panByKeyboard = useCallback(
    (dx: number, dy: number) => {
      if (zoomRef.current <= 1) return;
      panRef.current.x += dx;
      panRef.current.y += dy;
      clampPan();
      applyTransform();
    },
    [clampPan, applyTransform],
  );

  useEffect(() => {
    if (!enabled || zoom > 1) return;
    panRef.current = { x: 0, y: 0 };
    if (imgEl) imgEl.style.transform = "";
  }, [zoom, enabled, imgEl]);

  useEffect(() => {
    if (!enabled || zoom <= 1) return;
    clampPan();
    applyTransform();
  }, [zoom, enabled, clampPan, applyTransform]);

  // Boosts a genuinely tiny source image up to minDisplaySize on its
  // shorter side; never upscales an image already at or above it (the
  // default browser width:auto/height:auto behavior already caps normal
  // images at their natural size).
  const applyMinSize = useCallback(() => {
    if (!imgEl?.naturalWidth || !imgEl.naturalHeight) return;
    const smaller = Math.min(imgEl.naturalWidth, imgEl.naturalHeight);
    if (smaller >= minDisplaySize) {
      imgEl.style.width = "";
      imgEl.style.height = "";
      return;
    }
    const scale = minDisplaySize / smaller;
    imgEl.style.width = `${Math.round(imgEl.naturalWidth * scale)}px`;
    imgEl.style.height = `${Math.round(imgEl.naturalHeight * scale)}px`;
  }, [imgEl, minDisplaySize]);

  useEffect(() => {
    if (!imgEl) return;
    // A cached image may already be complete by the time this ref fires,
    // in which case 'load' would never dispatch.
    if (imgEl.complete && imgEl.naturalWidth) {
      applyMinSize();
      return;
    }
    imgEl.addEventListener("load", applyMinSize);
    return () => imgEl.removeEventListener("load", applyMinSize);
  }, [imgEl, applyMinSize]);

  useEffect(() => {
    if (!enabled || !viewportEl) return;

    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      const next = Math.min(
        maxZoom,
        Math.max(1, zoomRef.current - e.deltaY * ZOOM_SENSITIVITY),
      );
      if (next !== zoomRef.current) setZoom(next);
    };

    // Shared by the mouse/pen path and touch's own single-finger path
    // below (tap-to-zoom, drag-to-pan-when-zoomed) - one definition so the
    // two can never silently drift apart.
    const startSinglePointer = (x: number, y: number) => {
      downRef.current = { x, y, zoom: zoomRef.current };
      if (zoomRef.current > 1) {
        draggingRef.current = true;
        lastPointerRef.current = { x, y };
      }
    };

    const onPointerDown = (e: PointerEvent) => {
      if (e.pointerType !== "touch") {
        if (e.button !== 0 && e.pointerType === "mouse") return;
        startSinglePointer(e.clientX, e.clientY);
        if (zoomRef.current > 1) viewportEl.setPointerCapture(e.pointerId);
        return;
      }

      // Touch: track every simultaneously-down finger. Capturing on the
      // viewport keeps move/up events arriving even if a finger drifts
      // outside its bounds mid-gesture - already relied on above for the
      // when-zoomed mouse/pen drag case, extended here to every touch.
      touchPointsRef.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
      viewportEl.setPointerCapture(e.pointerId);

      if (touchPointsRef.current.size === 2) {
        // A second finger just landed - hand off from any single-finger
        // tap/drag state that was in flight to a fresh pinch baseline.
        draggingRef.current = false;
        downRef.current = null;
        const [a, b] = Array.from(touchPointsRef.current.values());
        if (a && b) {
          const rect = viewportEl.getBoundingClientRect();
          const startAnchorX = (a.x + b.x) / 2 - (rect.left + rect.width / 2);
          const startAnchorY = (a.y + b.y) / 2 - (rect.top + rect.height / 2);
          const startZoom = zoomRef.current;
          const startPan = panRef.current;
          pinchRef.current = {
            startDist: Math.max(Math.hypot(a.x - b.x, a.y - b.y), 1),
            startZoom,
            ux: (startAnchorX - startPan.x) / startZoom,
            uy: (startAnchorY - startPan.y) / startZoom,
          };
        }
      } else if (touchPointsRef.current.size === 1) {
        startSinglePointer(e.clientX, e.clientY);
      }
    };

    const onPointerMove = (e: PointerEvent) => {
      if (
        e.pointerType === "touch" &&
        touchPointsRef.current.has(e.pointerId)
      ) {
        touchPointsRef.current.set(e.pointerId, {
          x: e.clientX,
          y: e.clientY,
        });
      }

      if (pinchRef.current && touchPointsRef.current.size === 2) {
        const [a, b] = Array.from(touchPointsRef.current.values());
        if (!a || !b) return;
        const dist = Math.hypot(a.x - b.x, a.y - b.y);
        const { startDist, startZoom, ux, uy } = pinchRef.current;
        const nextZoom = Math.min(
          maxZoom,
          Math.max(1, startZoom * (dist / startDist)),
        );

        // Anchored on the pinch's STARTING midpoint, via the same math as
        // the click-to-zoom handler below: ux/uy (the unscaled image-space
        // point under the midpoint at the pinch's start) was solved once,
        // when the gesture began (see the pointerdown handler above) - NOT
        // recomputed from the live midpoint on every move. Using the live
        // midpoint there too would silently cancel out any pure two-finger
        // translation (both fingers moving together at a constant
        // distance): with ux/uy tracking the live midpoint, the solved pan
        // stays anchored at the gesture's starting pan regardless of how
        // far both fingers travel together, so the image never follows a
        // real two-finger pan - confirmed by working through the algebra,
        // not just observed. Re-deriving the pan that keeps this SAME,
        // fixed image-space point under the CURRENT live midpoint is what
        // makes the content between your fingers track them - during a
        // pinch (the distance changes) and during a plain two-finger pan
        // (the distance doesn't) alike.
        const rect = viewportEl.getBoundingClientRect();
        const anchorX = (a.x + b.x) / 2 - (rect.left + rect.width / 2);
        const anchorY = (a.y + b.y) / 2 - (rect.top + rect.height / 2);
        panRef.current = {
          x: anchorX - nextZoom * ux,
          y: anchorY - nextZoom * uy,
        };
        setZoom(nextZoom);
        return;
      }

      if (!draggingRef.current || !lastPointerRef.current) return;
      const dx = e.clientX - lastPointerRef.current.x;
      const dy = e.clientY - lastPointerRef.current.y;
      lastPointerRef.current = { x: e.clientX, y: e.clientY };
      panRef.current.x += dx;
      panRef.current.y += dy;
      clampPan();
      applyTransform();
    };

    const onPointerUp = (e: PointerEvent) => {
      if (touchPointsRef.current.has(e.pointerId)) {
        touchPointsRef.current.delete(e.pointerId);
        if (touchPointsRef.current.size < 2) pinchRef.current = null;
        if (touchPointsRef.current.size > 0) {
          // A pinch just ended (one finger lifted, one still down) - not a
          // tap, and the remaining finger isn't a fresh single-finger
          // gesture either. Settle at the pinch's final zoom rather than
          // running the mouse/pen click-vs-drag logic below for it.
          draggingRef.current = false;
          lastPointerRef.current = null;
          downRef.current = null;
          return;
        }
      }

      draggingRef.current = false;
      lastPointerRef.current = null;
      const down = downRef.current;
      downRef.current = null;
      if (!down) return;
      const dist = Math.hypot(e.clientX - down.x, e.clientY - down.y);
      if (dist > CLICK_DISTANCE_THRESHOLD) return; // a drag, not a click

      if (down.zoom > 1) {
        reset();
        return;
      }
      // Solve for the pan that keeps the clicked point under the cursor
      // after zooming: a point at offset (ux,uy) from center maps to
      // pan + zoom*(ux,uy), so pan = (ux,uy)*(1-zoom) holds it in place.
      const rect = viewportEl.getBoundingClientRect();
      const ux = e.clientX - (rect.left + rect.width / 2);
      const uy = e.clientY - (rect.top + rect.height / 2);
      const target = Math.min(CLICK_ZOOM_LEVEL, maxZoom);
      panRef.current = { x: ux * (1 - target), y: uy * (1 - target) };
      setZoom(target);
    };

    viewportEl.addEventListener("wheel", onWheel, { passive: false });
    viewportEl.addEventListener("pointerdown", onPointerDown);
    viewportEl.addEventListener("pointermove", onPointerMove);
    viewportEl.addEventListener("pointerup", onPointerUp);
    viewportEl.addEventListener("pointercancel", onPointerUp);
    return () => {
      viewportEl.removeEventListener("wheel", onWheel);
      viewportEl.removeEventListener("pointerdown", onPointerDown);
      viewportEl.removeEventListener("pointermove", onPointerMove);
      viewportEl.removeEventListener("pointerup", onPointerUp);
      viewportEl.removeEventListener("pointercancel", onPointerUp);
      touchPointsRef.current.clear();
      pinchRef.current = null;
    };
  }, [enabled, maxZoom, viewportEl, clampPan, applyTransform, reset]);

  const imgStyle: CSSProperties = {};

  return {
    zoom,
    isZoomed,
    imgRef,
    viewportRef,
    imgStyle,
    reset,
    zoomIn: () => zoomBy(1),
    zoomOut: () => zoomBy(-1),
    panByKeyboard,
    // Raw elements, not just the callback refs - Lightbox.tsx's caption
    // width/height sync hooks need to measure these directly.
    imgEl,
    viewportEl,
  };
}
