import { useEffect, useRef, useState } from "react";
import { readLengthProperty } from "../../shared/scrollOffset";

/**
 * The docked tab bar shared by every `<met-tabs>` on the page.
 *
 * The tab strip itself never pins: it stays exactly where the author put
 * it, in whatever variant they chose, and scrolls away with the page. Once
 * it has scrolled out from under the site header while its panels are
 * still being read, a separate, compact DOCK slides in below the header:
 * a full-width bar of text tabs with an underline indicator (Tabs.css
 * `.met-tabs__dock`). Scrolling back up to the strip slides the dock away
 * again. One design for every variant, so a pinned bar never has to
 * imitate a look (boxed legacy tabs, a segmented track) that was made for
 * sitting still.
 *
 * `sticky` decides when the dock is offered:
 * - `auto` (the default): on narrower viewports (under 64rem) for every
 *   variant - there the strip is far away once you are reading, and the
 *   dock is the way back. On wider viewports for every variant except
 *   `legacy`, which keeps the university's classic, unpinned behavior.
 *   Never in a SHORT viewport (a phone held sideways, under 30rem tall),
 *   where any pinned bar costs too much of the screen.
 * - `always`: at every size.
 * - `none`: never.
 *
 * A vertical tab column beside its panels needs no dock - Tabs.css simply
 * keeps the column in view (it covers nothing). Collapsed into a top
 * strip by a narrow container, it docks like a horizontal strip.
 *
 * Whatever the site does with its own header is the site's business: when
 * it slides its header away and lowers `--met-tabs-sticky-top` (spp2115's
 * navbar.js does on narrower screens), the dock glides up with it.
 *
 * A strip above its panels publishes `--met-tabs-bleed-left` /
 * `--met-tabs-bleed-right` (the host's distance to each viewport edge, so
 * the dock spans the full viewport while its tabs line up with the text
 * column) and `data-edge-to-edge` when the host nearly spans the viewport
 * and no card around it is narrower (the strip then scrolls to the
 * screen's edges, Tabs.css).
 * While the dock is offered, the host carries `data-dockable` and
 * publishes `--met-tabs-strip-height`, the dock's height, so deep links and
 * in-page jumps (shared/scrollOffset.ts, `scroll-margin`) land below it.
 * While the dock is showing, the host carries `data-docked`.
 *
 * Cost: resize-driven geometry is measured by a ResizeObserver, never per
 * frame. One IntersectionObserver per instance decides whether the tab set
 * is on screen at all; only then does it join ONE shared, passive,
 * rAF-throttled scroll listener that does all reads for every subscriber
 * first and all (change-only) writes after.
 */

/**
 * Whether something between the host and the screen's edges draws or clips
 * an edge of its own - a card's border, shadow or background, or a box that
 * hides its overflow - and is narrower than the screen. A strip running
 * edge to edge would cross that edge, out of the card, so it stays in its
 * column there. Boxes that span the whole screen (the page's own wrappers)
 * do not count: running to their edges is running to the screen's.
 */
export function insideFrame(host: Element, viewport: number): boolean {
  let el: Element | null = host;
  while (el) {
    const root: Node = el.getRootNode();
    el = el.parentElement ?? (root instanceof ShadowRoot ? root.host : null);
    if (!el || el === document.body || el === document.documentElement) {
      return false;
    }
    const rect = el.getBoundingClientRect();
    if (rect.left <= 0.5 && rect.right >= viewport - 0.5) continue;
    const style = getComputedStyle(el);
    const edge = (side: "Left" | "Right") =>
      style[`border${side}Style`] !== "none" &&
      Number.parseFloat(style[`border${side}Width`]) > 0;
    if (
      edge("Left") ||
      edge("Right") ||
      style.boxShadow !== "none" ||
      style.overflowX !== "visible" ||
      style.backgroundImage !== "none" ||
      !/^(?:transparent|rgba\(.*,\s*0\))$/.test(style.backgroundColor)
    ) {
      return true;
    }
  }
  return false;
}

export type TabsStickyMode = "auto" | "always" | "none";

/** Below this viewport width `sticky="auto"` docks every variant. */
export const DOCK_NARROW_QUERY = "(max-width: 63.99rem)";
/**
 * A host this close to both viewport edges (the page's own gutter on a
 * phone or a narrow window) runs its strip edge to edge.
 */
const EDGE_TO_EDGE_PX = 40;
/** In a viewport this short `sticky="auto"` never docks. */
export const DOCK_SHORT_QUERY = "(max-height: 30rem)";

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

function matches(query: string): boolean {
  return typeof window.matchMedia === "function"
    ? window.matchMedia(query).matches
    : false;
}

/** Whether `sticky` offers the dock in the current viewport. */
export function dockAllowed(mode: TabsStickyMode, variant: string): boolean {
  if (mode === "none") return false;
  if (mode === "always") return true;
  if (matches(DOCK_SHORT_QUERY)) return false;
  return variant !== "legacy" || matches(DOCK_NARROW_QUERY);
}

/**
 * Whether the strip sits ABOVE its panels (horizontal, or a vertical column
 * collapsed into a top strip by Tabs.css's narrow-container rule) rather
 * than beside them.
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

/** Re-renders when either viewport query flips. */
function useViewportQueries(enabled: boolean): number {
  const [version, setVersion] = useState(0);
  useEffect(() => {
    if (!enabled || typeof window.matchMedia !== "function") return;
    const lists = [DOCK_NARROW_QUERY, DOCK_SHORT_QUERY].map((q) =>
      window.matchMedia(q),
    );
    const bump = () => setVersion((v) => v + 1);
    for (const list of lists) list.addEventListener("change", bump);
    return () => {
      for (const list of lists) list.removeEventListener("change", bump);
    };
  }, [enabled]);
  return version;
}

export function useTabsDock({
  mode,
  variant,
  hostEl,
  barEl,
  dockEl,
  orientation,
  onDock,
  onUndock,
}: {
  mode: TabsStickyMode;
  variant: string;
  hostEl: HTMLElement | undefined;
  barEl: HTMLElement | null;
  dockEl: HTMLElement | null;
  orientation: "horizontal" | "vertical";
  /** After the dock appears (e.g. bring the active tab into its view). */
  onDock?: () => void;
  /** Before the dock disappears (e.g. hand focus back to the strip). */
  onUndock?: () => void;
}): { allowed: boolean } {
  // Re-renders when a viewport query flips, so `allowed` is recomputed.
  useViewportQueries(mode === "auto");
  const allowed = dockAllowed(mode, variant);
  const [onTop, setOnTop] = useState(orientation === "horizontal");
  const [onScreen, setOnScreen] = useState(false);
  const dockable = allowed && onTop;
  const callbacks = useRef({ onDock, onUndock });
  callbacks.current = { onDock, onUndock };

  // Which side of its panels the strip is on - only a vertical column can
  // change that (Tabs.css collapses it into a top strip when narrow).
  useEffect(() => {
    if (!hostEl || !barEl) return;
    const measure = () => setOnTop(stripIsOnTop(orientation, hostEl, barEl));
    measure();
    if (orientation === "horizontal" || typeof ResizeObserver !== "function") {
      return;
    }
    const observer = new ResizeObserver(measure);
    observer.observe(hostEl);
    observer.observe(barEl);
    return () => observer.disconnect();
  }, [hostEl, barEl, orientation]);

  // Resize-driven geometry of a strip above its panels: the viewport bleed
  // (for the dock, and for a strip that runs edge to edge - `data-edge-to-
  // edge` when the host nearly spans the viewport, so the strip scrolls to
  // the screen's edges instead of stopping short of them) and, while
  // dockable, the dock's height.
  useEffect(() => {
    if (!onTop || !hostEl) return;
    const publish = () => {
      const rect = hostEl.getBoundingClientRect();
      const viewport = document.documentElement.clientWidth;
      // Floored, so nothing bleeds past the viewport (no sideways scroll
      // from a half pixel).
      const left = Math.max(0, Math.floor(rect.left));
      const right = Math.max(0, Math.floor(viewport - rect.right));
      setPx(hostEl, "--met-tabs-bleed-left", left);
      setPx(hostEl, "--met-tabs-bleed-right", right);
      toggle(
        hostEl,
        "data-edge-to-edge",
        rect.width > 0 &&
          Math.max(left, right) <= EDGE_TO_EDGE_PX &&
          !insideFrame(hostEl, viewport),
      );
      if (dockable && dockEl) {
        setPx(hostEl, "--met-tabs-strip-height", dockEl.offsetHeight);
      }
    };
    publish();
    if (dockable) hostEl.setAttribute("data-dockable", "");
    const observer =
      typeof ResizeObserver === "function"
        ? new ResizeObserver(publish)
        : undefined;
    observer?.observe(hostEl);
    if (dockable && dockEl) observer?.observe(dockEl);
    // The host's distance to the viewport edges also changes when only the
    // window (not the host) resizes, e.g. a centered column.
    window.addEventListener("resize", publish, { passive: true });
    return () => {
      observer?.disconnect();
      window.removeEventListener("resize", publish);
      hostEl.removeAttribute("data-dockable");
      hostEl.removeAttribute("data-edge-to-edge");
      for (const property of [
        "--met-tabs-strip-height",
        "--met-tabs-bleed-left",
        "--met-tabs-bleed-right",
      ]) {
        hostEl.style.removeProperty(property);
      }
    };
  }, [onTop, dockable, hostEl, dockEl]);

  // Only a tab set that is on screen needs to follow the scroll.
  useEffect(() => {
    if (!dockable || !hostEl || typeof IntersectionObserver !== "function") {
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
  }, [dockable, hostEl]);

  useEffect(() => {
    if (!dockable || !onScreen || !hostEl || !barEl || !dockEl) return;
    let docked = false;
    const subscriber: ScrollSubscriber = {
      read() {
        // The pin line can move at any time (a site header sliding away).
        const top = readLengthProperty(hostEl, "--met-tabs-sticky-top");
        const dockBottom = top + dockEl.offsetHeight;
        const bar = barEl.getBoundingClientRect();
        const host = hostEl.getBoundingClientRect();
        // Docked once the strip has gone up behind where the dock sits,
        // while enough of the panels is still on screen below the dock to
        // be worth navigating.
        docked = bar.bottom <= dockBottom + 1 && host.bottom > dockBottom + 48;
      },
      write() {
        const was = hostEl.hasAttribute("data-docked");
        if (was === docked) return;
        if (!docked) callbacks.current.onUndock?.();
        toggle(hostEl, "data-docked", docked);
        if (docked) callbacks.current.onDock?.();
      },
    };
    subscriber.read();
    subscriber.write();
    const unsubscribe = subscribe(subscriber);
    return () => {
      unsubscribe();
      if (hostEl.hasAttribute("data-docked")) {
        callbacks.current.onUndock?.();
        hostEl.removeAttribute("data-docked");
      }
    };
  }, [dockable, onScreen, hostEl, barEl, dockEl]);

  return { allowed };
}
