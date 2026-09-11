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

    const onPointerDown = (e: PointerEvent) => {
      if (e.button !== 0 && e.pointerType === "mouse") return;
      downRef.current = { x: e.clientX, y: e.clientY, zoom: zoomRef.current };
      if (zoomRef.current > 1) {
        draggingRef.current = true;
        lastPointerRef.current = { x: e.clientX, y: e.clientY };
        viewportEl.setPointerCapture(e.pointerId);
      }
    };
    const onPointerMove = (e: PointerEvent) => {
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
    // Raw elements, not just the callback refs - Lightbox.tsx's caption
    // width/height sync hooks need to measure these directly.
    imgEl,
    viewportEl,
  };
}
