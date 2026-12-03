import { prefersReducedMotion } from "./prefersReducedMotion";

/**
 * Scrolling that respects the page's fixed and sticky chrome: a fixed site
 * header (whose height the site publishes as `--met-tabs-sticky-top`, e.g.
 * spp2115's navbar.js -> `--meteo-navbar-offset`) and any pinned
 * `<met-tabs>` strip (which publishes its own height as
 * `--met-tabs-strip-height`). Without this, a scrolled-to target lands
 * underneath both.
 */

const GAP_PX = 12;

/** A CSS length custom property in px (`px`, `rem`/`em` against the root). */
export function readLengthProperty(el: Element, property: string): number {
  if (typeof getComputedStyle !== "function") return 0;
  const raw = getComputedStyle(el).getPropertyValue(property).trim();
  if (!raw) return 0;
  const value = Number.parseFloat(raw);
  if (!Number.isFinite(value)) return 0;
  return /r?em$/.test(raw)
    ? value *
        Number.parseFloat(
          getComputedStyle(document.documentElement).fontSize || "16",
        )
    : value;
}

/**
 * How far below the viewport top content must sit to be visible for
 * `target`: the sticky offset plus the height of every pinned tab strip
 * of a `<met-tabs>` that contains it.
 */
export function stickyOffset(target: Element): number {
  let offset = readLengthProperty(target, "--met-tabs-sticky-top");
  for (
    let tabs = target.closest("met-tabs");
    tabs;
    tabs = tabs.parentElement?.closest("met-tabs") ?? null
  ) {
    if (tabs.hasAttribute("data-stuck-capable")) {
      offset = Math.max(
        offset,
        readLengthProperty(tabs, "--met-tabs-sticky-top") +
          readLengthProperty(tabs, "--met-tabs-strip-height"),
      );
    }
  }
  return offset;
}

/**
 * Scrolls `target`'s top just below the page chrome (see `stickyOffset`),
 * smoothly unless the reader prefers reduced motion. `block: "center"`
 * centers it instead, still never under the chrome.
 */
export function scrollIntoViewBelowChrome(
  target: Element,
  options: { block?: "start" | "center"; smooth?: boolean } = {},
): void {
  const offset = stickyOffset(target);
  const rect = target.getBoundingClientRect();
  // Centered in the visible area below the chrome, or start-aligned (just
  // below it) when start was asked for or the target is taller than that.
  const room = window.innerHeight - offset;
  const lead =
    options.block === "center"
      ? Math.max(GAP_PX, (room - rect.height) / 2)
      : GAP_PX;
  const top = window.scrollY + rect.top - offset - lead;
  window.scrollTo({
    top: Math.max(0, top),
    behavior:
      prefersReducedMotion() || options.smooth === false ? "auto" : "smooth",
  });
}
