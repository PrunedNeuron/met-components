import { isRtl } from "../../shared/direction";
import type { Engine, EngineOptions } from "./engine";

/** Same gesture constants as the lightbox swipe (`useLightboxSwipe.ts`). */
const SWIPE_MIN_DISTANCE_PX = 50;
const SWIPE_DOMINANCE = 1.5;
const WHEEL_MIN_DELTA = 24;
const WHEEL_COOLDOWN_MS = 650;

/**
 * The fading engine: slides are stacked by CSS and the active one carries
 * `data-active`; the outgoing one carries `data-leaving` while it fades
 * out. Opacity is animated on the media only, never on the slide, so a
 * glass caption never has an animating-opacity ancestor (Carousel.css).
 * Inactive slides are `inert`. Swipe and wheel are plain pointer/wheel
 * listeners; `touch-action: pan-y` (CSS) keeps vertical page scroll native.
 */
export function createFadeEngine(
  opts: EngineOptions & { wheel: boolean; duration(): number },
): Engine {
  const { track, slides, onIndex, onStep } = opts;
  let current = slides.findIndex((s) => s.hasAttribute("data-active"));
  let leavingTimer = 0;
  let leaving: HTMLElement | null = null;

  function show(index: number, instant: boolean): void {
    const next = slides[index];
    if (!next) return;
    const from = current >= 0 ? slides[current] : undefined;
    if (leaving && leaving !== next) leaving.removeAttribute("data-leaving");
    window.clearTimeout(leavingTimer);
    if (from && from !== next) {
      if (!instant && !opts.reducedMotion()) {
        from.setAttribute("data-leaving", "");
        leaving = from;
        leavingTimer = window.setTimeout(() => {
          from.removeAttribute("data-leaving");
          if (leaving === from) leaving = null;
        }, opts.duration());
      }
      from.removeAttribute("data-active");
      from.inert = true;
    }
    next.removeAttribute("data-leaving");
    next.setAttribute("data-active", "");
    next.inert = false;
    current = index;
  }

  // Initial state: everything but the active slide is inert.
  if (current < 0) current = 0;
  slides.forEach((s, i) => {
    s.toggleAttribute("data-active", i === current);
    s.inert = i !== current;
  });

  // Swipe -------------------------------------------------------------
  let startX = 0;
  let startY = 0;
  let pointerId = -1;
  let dragged = false;

  const onDown = (e: PointerEvent): void => {
    if (e.pointerType === "mouse" && e.button !== 0) return;
    pointerId = e.pointerId;
    startX = e.clientX;
    startY = e.clientY;
    dragged = false;
  };
  const onUp = (e: PointerEvent): void => {
    if (e.pointerId !== pointerId) return;
    pointerId = -1;
    const dx = e.clientX - startX;
    const dy = e.clientY - startY;
    if (
      Math.abs(dx) < SWIPE_MIN_DISTANCE_PX ||
      Math.abs(dx) < Math.abs(dy) * SWIPE_DOMINANCE
    ) {
      return;
    }
    dragged = true;
    // Dragging left reveals the next slide in a left-to-right page.
    const forward = isRtl(track) ? dx > 0 : dx < 0;
    onStep(forward ? 1 : -1);
  };
  const onCancel = (): void => {
    pointerId = -1;
  };
  // A drag that ends on a link must not also follow it.
  const onClick = (e: MouseEvent): void => {
    if (!dragged) return;
    dragged = false;
    e.preventDefault();
    e.stopPropagation();
  };

  track.addEventListener("pointerdown", onDown, { passive: true });
  track.addEventListener("pointerup", onUp, { passive: true });
  track.addEventListener("pointercancel", onCancel, { passive: true });
  track.addEventListener("click", onClick, true);

  // Wheel (opt-in, horizontal gestures only) -----------------------------
  let wheelUntil = 0;
  const onWheel = (e: WheelEvent): void => {
    if (Math.abs(e.deltaX) < Math.abs(e.deltaY)) return;
    if (Math.abs(e.deltaX) < WHEEL_MIN_DELTA) return;
    e.preventDefault();
    const now = performance.now();
    if (now < wheelUntil) return;
    wheelUntil = now + WHEEL_COOLDOWN_MS;
    const forward = isRtl(track) ? e.deltaX < 0 : e.deltaX > 0;
    onStep(forward ? 1 : -1);
  };
  if (opts.wheel) track.addEventListener("wheel", onWheel, { passive: false });

  return {
    goTo(index, instant = false) {
      if (index === current) return;
      show(index, instant);
      onIndex(index, false);
    },
    pages() {
      return slides.length;
    },
    destroy() {
      window.clearTimeout(leavingTimer);
      for (const s of slides) {
        s.removeAttribute("data-leaving");
        s.inert = false;
      }
      track.removeEventListener("pointerdown", onDown);
      track.removeEventListener("pointerup", onUp);
      track.removeEventListener("pointercancel", onCancel);
      track.removeEventListener("click", onClick, true);
      track.removeEventListener("wheel", onWheel);
    },
  };
}
