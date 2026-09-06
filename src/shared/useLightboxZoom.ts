import type { CSSProperties } from "react";
import { useCallback, useEffect, useRef, useState } from "react";

const ZOOM_SENSITIVITY = 0.0022;
export const DEFAULT_MAX_ZOOM = 4;
const CLICK_ZOOM_LEVEL = 2;
// Anything under this on BOTH axes is treated as a "click" rather than a
// drag - real pointer input always jitters a pixel or two even when the
// user's intent is a plain click, so a hard 0px threshold would make
// clicking unreliable.
const CLICK_DISTANCE_THRESHOLD = 6;
// A genuinely tiny source image (an icon, a small logo) shown at its own
// natural size in a big dark lightbox looks lost/broken - this is the
// floor its SMALLER natural dimension gets scaled up to. Never applies to
// an image that's already at least this size in both dimensions.
const DEFAULT_MIN_DISPLAY_SIZE = 220;

/**
 * Mousewheel-zoom + click-to-zoom + drag-to-pan for a lightbox image, via
 * CSS transform (translate + scale) applied directly to the image - NOT
 * native browser scroll (see the pan implementation notes below for why).
 *
 * Also handles two related sizing concerns for the SAME image element:
 * - Never upscaling a large/normal image beyond its own natural
 *   resolution (the default <img> width:auto/height:auto behavior
 *   already does this - this hook doesn't need to do anything special
 *   for it, just avoid ever setting an explicit size LARGER than what
 *   the browser would already render).
 * - Giving a genuinely tiny image (icon-sized) a sensible MINIMUM display
 *   size instead of rendering it at its own tiny natural resolution -
 *   see applyMinSize below.
 *
 * PAN MATH: transform is applied as `translate(x,y) scale(z)`. Confirmed
 * empirically (not just reasoned about - a real browser test was run) that
 * CSS applies scale to the element FIRST and then translates the
 * ALREADY-SCALED result by the UNSCALED (x,y) amount - translate(50px,...)
 * with scale(3) produces exactly 50px of on-screen movement, not 150px.
 * An earlier version of this hook divided the pointer delta by the
 * current zoom level before applying it, which is only correct for the
 * OPPOSITE transform order (`scale() translate()`) - that was the actual
 * cause of a real, reported bug: dragging barely moved the image at all,
 * under-applying the pan by a factor of the zoom level. Pan values here
 * are plain on-screen pixels, matching what the corrected math needs.
 *
 * CLICK VS DRAG: a plain click (movement below CLICK_DISTANCE_THRESHOLD
 * between pointerdown and pointerup) toggles zoom - resets to 1x if
 * already zoomed, or zooms in to CLICK_ZOOM_LEVEL anchored on the CLICKED
 * POINT (not just the image center) if not. This is a one-shot
 * computation (not a continuous per-tick adjustment like cursor-anchored
 * WHEEL-zooming would need), so it's simple to get exactly right: solve
 * for the pan that keeps the clicked point under the cursor after the
 * zoom level changes.
 *
 * Pointer AND wheel handling are wired up via NATIVE addEventListener,
 * NOT React's JSX onWheel/onPointerDown/Move/Up props - confirmed
 * empirically that the synthetic versions never fired at all in this
 * component's actual DokuWiki/Shadow-DOM/r2wc rendering context.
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
  // Pan offset in on-screen pixels (see the transform-order doc comment
  // above) - kept in a ref and applied directly to the DOM on every
  // pointer move for smoothness, rather than round-tripping through
  // React state on every pixel of movement.
  const panRef = useRef({ x: 0, y: 0 });
  const zoomRef = useRef(1);
  zoomRef.current = zoom;

  // Both the image and the viewport are callback refs (backed by state,
  // not plain useRef) - both elements only exist in the DOM while the
  // lightbox is actually open (inside a conditionally-rendered block), so
  // a plain ref's .current would be null the first time any effect runs
  // (component mount, lightbox still closed) and would never re-run once
  // the lightbox actually opens, since none of enabled/zoom/maxZoom
  // change at that point. Confirmed this exact bug empirically twice
  // already in this project (this hook's own viewportRef, and
  // useExpandableCaption's contentRef) - applying the same fix to imgRef
  // preemptively here rather than waiting to rediscover it a third time.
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
    // The image's own natural (unscaled) LAYOUT box size - offsetWidth/
    // Height already reflect the fit-to-viewport (or min-display-size
    // boosted, see applyMinSize) size at zoom=1, since transform doesn't
    // affect layout size, only paint. overflowX/Y is in real on-screen
    // pixels (the scaled image's size minus the viewport's), and since
    // pan is ALSO tracked in direct on-screen pixels, the clamp bound is
    // just that overflow directly, with no division by z.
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
  // center (a button press has no "cursor position over the image" to
  // anchor on the way a click or wheel-tick does).
  const zoomBy = useCallback(
    (delta: number) => {
      setZoom((z) => Math.min(maxZoom, Math.max(1, z + delta)));
    },
    [maxZoom],
  );

  useEffect(() => {
    if (!enabled || zoom > 1) return;
    // Zoom returned to 1 (or was never engaged) - clear any leftover pan.
    panRef.current = { x: 0, y: 0 };
    if (imgEl) imgEl.style.transform = "";
  }, [zoom, enabled, imgEl]);

  useEffect(() => {
    if (!enabled || zoom <= 1) return;
    clampPan();
    applyTransform();
  }, [zoom, enabled, clampPan, applyTransform]);

  // Gives a genuinely tiny source image (an icon, a small logo) a
  // sensible minimum display size instead of rendering it at its own
  // tiny natural resolution, where it would look lost/broken in a large
  // dark lightbox - while never upscaling a normal/large image beyond
  // its own natural resolution (the default browser behavior for an
  // <img> with no explicit width/height already guarantees that; this
  // only ever ADDS an explicit size for the specific case where the
  // natural size is smaller than minDisplaySize). Applied once per
  // loaded image, using its real naturalWidth/naturalHeight - not a
  // guess. Runs BEFORE zoom's own "capture base size" logic ever could
  // (zoom can only change via user interaction, which can't happen until
  // after the image is visible), so the zoom feature automatically
  // treats this boosted size as the correct starting point.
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
    // Cached-image race (same pattern as shared/useImageLoadStatus.ts) -
    // the image may already be fully loaded by the time this callback
    // ref fires, in which case 'load' below would never fire at all.
    if (imgEl.complete && imgEl.naturalWidth) {
      applyMinSize();
      return;
    }
    imgEl.addEventListener("load", applyMinSize);
    return () => imgEl.removeEventListener("load", applyMinSize);
  }, [imgEl, applyMinSize]);

  // Keeps the lightbox FRAME (toolbar + caption, via the ancestor
  // .met-figure__lightbox-figure / .met-figure-grid__lightbox-figure grid
  // box - reached via viewportEl.parentElement, since the JSX in both
  // Figure.tsx and FigureGrid.tsx nests .met-lightbox-viewport as that
  // element's direct child, immediately after the toolbar row) matched to
  // the image's ACTUAL rendered width - not its natural/intrinsic pixel
  // width, which is what the browser's own CSS Grid auto-sizing otherwise
  // falls back to.
  //
  // Root cause, confirmed via a real-browser Playwright measurement, not
  // assumed from reading the CSS: for a HEIGHT-constrained image (the
  // common case for a portrait-oriented or multi-panel figure, where
  // max-height, not max-width, is what actually limits its rendered
  // size), the grid container's own "auto" column-width sizing pass has
  // no way to know the image's eventual height-resolved width in
  // advance - that resolution is itself circular (it depends on how much
  // vertical room the toolbar/caption rows leave, which depends on the
  // container's own height, which is what's being solved for) - so
  // browsers fall back to the image's intrinsic/natural size as its
  // max-content contribution instead. Confirmed concretely: a 1000x1800
  // test image, height-constrained down to a 404px rendered width inside
  // the viewport, produced a 1000px-wide toolbar/caption/figure box - not
  // 404px - matching the user-reported symptom (buttons "far away" from
  // a tall image's actual edges) exactly, and confirmed unrelated to zoom
  // state (identical box width before and after a click-to-zoom, since
  // zoom is a pure paint-only CSS transform, never a layout change - see
  // this file's own top-level comment).
  //
  // Fixed here, not in CSS, because there is no pure-CSS way to hand the
  // GRID CONTAINER an already-resolved width once the height constraint
  // is known - CSS has no mechanism to feed a descendant's resolved paint
  // size back into an ancestor's own intrinsic-sizing pass. A
  // ResizeObserver on the image itself is the direct fix: it reports the
  // image's REAL, already-layout-resolved box size (whatever actually
  // determined it - height constraint, natural size, the tiny-image
  // floor in applyMinSize above, a window resize, anything), so setting
  // the ancestor's width from that measurement can never be wrong,
  // without needing to reimplement the browser's own sizing math. The
  // matching CSS `transition: width ...` on the ancestor (Figure.css/
  // FigureGrid.css) is what makes this animate smoothly - on the initial
  // open (in sync with the existing scale-in entrance) and on any later
  // change, such as a window resize altering how much height (and so
  // width) the image actually gets - rather than snapping.
  useEffect(() => {
    if (!imgEl) return;
    const figureEl = imgEl.closest<HTMLElement>(
      ".met-figure__lightbox-figure, .met-figure-grid__lightbox-figure",
    );
    if (!figureEl) return;

    const observer = new ResizeObserver((entries) => {
      const entry = entries[0];
      if (!entry) return;
      const width =
        entry.borderBoxSize?.[0]?.inlineSize ?? entry.contentRect.width;
      if (width > 0) {
        figureEl.style.width = `${width}px`;
      }
    });
    observer.observe(imgEl);
    return () => observer.disconnect();
  }, [imgEl]);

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
      // Zooming in from 1x, anchored on the clicked point: solve for the
      // pan that keeps that exact point under the cursor after scaling.
      // A point at local offset (ux,uy) from the image's center (the
      // transform-origin) maps to screen position pan + zoom*(ux,uy); for
      // that to still equal (ux,uy) after zooming, pan = (ux,uy)*(1-zoom).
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
  };
}
