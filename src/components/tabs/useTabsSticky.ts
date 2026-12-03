import { useEffect, useState } from "react";
import { prefersReducedMotion } from "../../shared/prefersReducedMotion";

/**
 * Sticky tab-strip behavior shared by every `<met-tabs>` on the page:
 *
 * - `always` pins the strip below the site chrome (`--met-tabs-sticky-top`)
 *   while its panels scroll past.
 * - `auto` (the default) does the same, except that a NARROW strip (a phone,
 *   or a narrow column: under `NARROW_PX` wide) slides out of the way while
 *   the reader scrolls down and comes back the moment they scroll up, so it
 *   never permanently eats a small screen. Reduced motion keeps it pinned.
 * - `none` never pins.
 *
 * While pinnable, the host carries `data-stuck-capable` and publishes the
 * strip's height as `--met-tabs-strip-height` (shared/scrollOffset.ts reads
 * both so deep links and in-page jumps land below the strip, and CSS uses
 * them for `scroll-margin`). While actually pinned it carries `data-stuck`,
 * and while slid away `data-sticky-hidden`.
 *
 * Cost: one IntersectionObserver per instance decides whether the tab set
 * is on screen at all; only then does it join ONE shared, passive,
 * rAF-throttled scroll listener, which reads two rects per frame and only
 * writes attributes when a value actually changes. Nothing animates but
 * `transform` (Tabs.css), so the slide never shifts layout.
 */

export type TabsStickyMode = "auto" | "always" | "none";

/** Container width under which `auto` hides on scroll-down (40rem). */
const NARROW_PX = 640;
/** Downward travel before the strip slides away, and upward travel before it returns. */
const HIDE_AFTER_PX = 48;
const SHOW_AFTER_PX = 8;

/**
 * Normalizes every accepted spelling, including the old boolean form
 * (`sticky`, `sticky="true"`, a configured `true` default -> `always`;
 * `sticky="false"`/`false` -> `none`). Anything unrecognized -> `auto`.
 */
export function resolveStickyMode(value: unknown): TabsStickyMode {
  if (value === true || value === "" || value === "true") return "always";
  if (value === false || value === "false") return "none";
  return value === "always" || value === "none" ? value : "auto";
}

type ScrollSubscriber = (scrollY: number, delta: number) => void;

const subscribers = new Set<ScrollSubscriber>();
let lastScrollY = 0;
let frame = 0;

function flush(): void {
  frame = 0;
  const y = window.scrollY;
  const delta = y - lastScrollY;
  lastScrollY = y;
  for (const subscriber of subscribers) subscriber(y, delta);
}

function onScroll(): void {
  if (!frame) frame = requestAnimationFrame(flush);
}

function subscribe(subscriber: ScrollSubscriber): () => void {
  if (subscribers.size === 0) {
    lastScrollY = window.scrollY;
    window.addEventListener("scroll", onScroll, { passive: true });
  }
  subscribers.add(subscriber);
  return () => {
    subscribers.delete(subscriber);
    if (subscribers.size === 0) {
      window.removeEventListener("scroll", onScroll);
      if (frame) cancelAnimationFrame(frame);
      frame = 0;
    }
  };
}

function toggle(el: Element, name: string, on: boolean): void {
  if (el.hasAttribute(name) !== on) el.toggleAttribute(name, on);
}

/**
 * Whether the strip sits ABOVE its panels (horizontal, or a vertical column
 * collapsed into a top strip by Tabs.css's narrow-container rule) rather
 * than beside them - only then does it cover their tops.
 */
function stripIsOnTop(
  orientation: "horizontal" | "vertical",
  host: HTMLElement,
  bar: HTMLElement,
): boolean {
  return (
    orientation === "horizontal" || bar.offsetWidth >= host.clientWidth - 1
  );
}

function readStickyTop(host: HTMLElement): number {
  const raw = getComputedStyle(host)
    .getPropertyValue("--met-tabs-sticky-top")
    .trim();
  const value = Number.parseFloat(raw);
  if (!Number.isFinite(value)) return 0;
  return /r?em$/.test(raw)
    ? value *
        Number.parseFloat(getComputedStyle(document.documentElement).fontSize)
    : value;
}

export function useTabsSticky({
  mode,
  hostEl,
  barEl,
  orientation,
}: {
  mode: TabsStickyMode;
  hostEl: HTMLElement | undefined;
  barEl: HTMLElement | null;
  orientation: "horizontal" | "vertical";
}): void {
  const [onScreen, setOnScreen] = useState(false);
  const pinned = mode !== "none";

  // data-stuck-capable + the published strip height.
  useEffect(() => {
    if (!pinned || !hostEl || !barEl) return;
    hostEl.setAttribute("data-stuck-capable", "");
    let observer: ResizeObserver | undefined;
    const publish = () => {
      const height = stripIsOnTop(orientation, hostEl, barEl)
        ? barEl.offsetHeight
        : 0;
      hostEl.style.setProperty("--met-tabs-strip-height", `${height}px`);
    };
    publish();
    if (typeof ResizeObserver === "function") {
      observer = new ResizeObserver(publish);
      observer.observe(barEl);
    }
    return () => {
      observer?.disconnect();
      hostEl.removeAttribute("data-stuck-capable");
      hostEl.style.removeProperty("--met-tabs-strip-height");
    };
  }, [pinned, hostEl, barEl, orientation]);

  // Only a tab set that is on screen needs to follow the scroll.
  useEffect(() => {
    if (!pinned || !hostEl || typeof IntersectionObserver !== "function") {
      return;
    }
    const observer = new IntersectionObserver((entries) => {
      const entry = entries[entries.length - 1];
      if (entry) setOnScreen(entry.isIntersecting);
    });
    observer.observe(hostEl);
    return () => {
      observer.disconnect();
      setOnScreen(false);
    };
  }, [pinned, hostEl]);

  useEffect(() => {
    if (!pinned || !onScreen || !hostEl || !barEl) return;
    const canHide = mode === "auto" && !prefersReducedMotion();
    let travel = 0;
    const show = () => {
      travel = 0;
      toggle(hostEl, "data-sticky-hidden", false);
    };
    const update = (_y: number, delta: number) => {
      const top = readStickyTop(hostEl);
      const host = hostEl.getBoundingClientRect();
      const stuck =
        host.top < top - 0.5 && host.bottom > top + barEl.offsetHeight;
      toggle(hostEl, "data-stuck", stuck);
      if (
        !canHide ||
        !stuck ||
        host.width >= NARROW_PX ||
        !stripIsOnTop(orientation, hostEl, barEl)
      ) {
        show();
        return;
      }
      // A focused tab (keyboard users) always keeps the strip in view.
      if (barEl.matches(":focus-within")) {
        show();
        return;
      }
      travel = Math.sign(delta) === Math.sign(travel) ? travel + delta : delta;
      if (travel > HIDE_AFTER_PX) {
        toggle(hostEl, "data-sticky-hidden", true);
      } else if (travel < -SHOW_AFTER_PX) {
        show();
      }
    };
    update(window.scrollY, 0);
    const unsubscribe = subscribe(update);
    barEl.addEventListener("focusin", show);
    return () => {
      unsubscribe();
      barEl.removeEventListener("focusin", show);
      toggle(hostEl, "data-stuck", false);
      toggle(hostEl, "data-sticky-hidden", false);
    };
  }, [pinned, onScreen, mode, hostEl, barEl, orientation]);
}
