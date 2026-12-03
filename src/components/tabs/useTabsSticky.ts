import { useEffect, useRef, useState } from "react";
import { readLengthProperty } from "../../shared/scrollOffset";

/**
 * Sticky tab-strip behavior shared by every `<met-tabs>` on the page:
 *
 * - `always` pins the strip below the site chrome (`--met-tabs-sticky-top`)
 *   while its panels scroll past.
 * - `auto` (the default) does the same, except in a SHORT viewport (a phone
 *   held sideways: under 30rem tall, see Tabs.css), where a pinned strip
 *   would eat a large part of the screen - there it scrolls away.
 * - `none` never pins.
 *
 * Whatever the site does with its own header is the site's business: when
 * it slides its header away and lowers `--met-tabs-sticky-top` (spp2115's
 * navbar.js does on narrower screens), the pinned strip glides up into the
 * freed space - Tabs.css transitions `top`.
 *
 * While pinnable, the host carries `data-stuck-capable` and publishes:
 * - `--met-tabs-strip-height`: the strip's height when it sits above its
 *   panels (shared/scrollOffset.ts and `scroll-margin` use it so deep links
 *   and in-page jumps land below the strip);
 * - `--met-tabs-bleed-left` / `--met-tabs-bleed-right`: the distance from
 *   the strip to each viewport edge, so the pinned backdrop can span the
 *   full viewport width like the site header while the tabs stay aligned
 *   with the text column;
 * - `data-strip-on-top`: the strip is above (not beside) its panels.
 * While actually pinned it carries `data-stuck`.
 *
 * Cost: geometry that only changes on resize is measured by a
 * ResizeObserver, never per frame. One IntersectionObserver per instance
 * decides whether the tab set is on screen at all; only then does it join
 * ONE shared, passive, rAF-throttled scroll listener that does all reads
 * for every subscriber first and all (change-only) writes after, so
 * several tab sets never force layout on each other.
 */

export type TabsStickyMode = "auto" | "always" | "none";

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

type ScrollSubscriber = {
  /** Layout reads only. */
  read: () => void;
  /** DOM writes only. */
  write: () => void;
};

const subscribers = new Set<ScrollSubscriber>();
let frame = 0;

function flush(): void {
  frame = 0;
  for (const subscriber of subscribers) subscriber.read();
  for (const subscriber of subscribers) subscriber.write();
}

function schedule(): void {
  if (!frame) frame = requestAnimationFrame(flush);
}

function subscribe(subscriber: ScrollSubscriber): () => void {
  if (subscribers.size === 0) {
    window.addEventListener("scroll", schedule, { passive: true });
    window.addEventListener("resize", schedule, { passive: true });
  }
  subscribers.add(subscriber);
  return () => {
    subscribers.delete(subscriber);
    if (subscribers.size === 0) {
      window.removeEventListener("scroll", schedule);
      window.removeEventListener("resize", schedule);
      if (frame) cancelAnimationFrame(frame);
      frame = 0;
    }
  };
}

function toggle(el: Element, name: string, on: boolean): void {
  if (el.hasAttribute(name) !== on) el.toggleAttribute(name, on);
}

function setPx(el: HTMLElement, property: string, value: number): void {
  const next = `${Math.round(value)}px`;
  if (el.style.getPropertyValue(property) !== next) {
    el.style.setProperty(property, next);
  }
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
  const pinnable = mode !== "none";
  // `--met-tabs-stuck-inset` as resolved for this strip (0 beside its
  // panels) - measured with the rest of the resize-driven geometry.
  const insetRef = useRef(0);

  // Resize-driven geometry: strip height, side, and the viewport bleed.
  useEffect(() => {
    if (!pinnable || !hostEl || !barEl) return;
    hostEl.setAttribute("data-stuck-capable", "");
    const publish = () => {
      const onTop = stripIsOnTop(orientation, hostEl, barEl);
      toggle(hostEl, "data-strip-on-top", onTop);
      const inset = onTop
        ? readLengthProperty(hostEl, "--met-tabs-stuck-inset-resolved")
        : 0;
      insetRef.current = inset;
      // The docked strip's full visual height: tabs plus the air above and
      // below them, so jumps land below all of it.
      setPx(
        hostEl,
        "--met-tabs-strip-height",
        onTop ? barEl.offsetHeight + 2 * inset : 0,
      );
      const rect = hostEl.getBoundingClientRect();
      const viewport = document.documentElement.clientWidth;
      // Floored, so the backdrop never overshoots the viewport (no sideways
      // scroll from a half pixel).
      setPx(
        hostEl,
        "--met-tabs-bleed-left",
        onTop ? Math.max(0, Math.floor(rect.left)) : 0,
      );
      setPx(
        hostEl,
        "--met-tabs-bleed-right",
        onTop ? Math.max(0, Math.floor(viewport - rect.right)) : 0,
      );
    };
    publish();
    const observer =
      typeof ResizeObserver === "function"
        ? new ResizeObserver(publish)
        : undefined;
    observer?.observe(barEl);
    observer?.observe(hostEl);
    // The host's distance to the viewport edges also changes when only the
    // window (not the host) resizes, e.g. a centered column.
    window.addEventListener("resize", publish, { passive: true });
    return () => {
      observer?.disconnect();
      window.removeEventListener("resize", publish);
      hostEl.removeAttribute("data-stuck-capable");
      hostEl.removeAttribute("data-strip-on-top");
      for (const property of [
        "--met-tabs-strip-height",
        "--met-tabs-bleed-left",
        "--met-tabs-bleed-right",
      ]) {
        hostEl.style.removeProperty(property);
      }
    };
  }, [pinnable, hostEl, barEl, orientation]);

  // Only a tab set that is on screen needs to follow the scroll.
  useEffect(() => {
    if (!pinnable || !hostEl || typeof IntersectionObserver !== "function") {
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
  }, [pinnable, hostEl]);

  useEffect(() => {
    if (!pinnable || !onScreen || !hostEl || !barEl) return;
    let stuck = false;
    const subscriber: ScrollSubscriber = {
      read() {
        // `position` is not sticky in a short viewport under `auto`
        // (Tabs.css), and the sticky top can change at any time (a site
        // header sliding away), so both are read here, before any write.
        if (getComputedStyle(barEl).position !== "sticky") {
          stuck = false;
          return;
        }
        const top =
          readLengthProperty(hostEl, "--met-tabs-sticky-top") +
          insetRef.current;
        const host = hostEl.getBoundingClientRect();
        stuck = host.top < top - 0.5 && host.bottom > top + barEl.offsetHeight;
      },
      write() {
        toggle(hostEl, "data-stuck", stuck);
      },
    };
    subscriber.read();
    subscriber.write();
    const unsubscribe = subscribe(subscriber);
    return () => {
      unsubscribe();
      toggle(hostEl, "data-stuck", false);
    };
  }, [pinnable, onScreen, hostEl, barEl]);
}
