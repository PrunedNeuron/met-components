/**
 * Whether `el` lays out right-to-left - its computed `direction`, so an
 * inherited `dir` (on `<html>`, a wrapper, or the element itself) and a
 * CSS `direction` all count. One shared check instead of each component
 * reading `dir`/`direction` its own way.
 */
export function isRtl(el: Element | null | undefined): boolean {
  if (!el) return false;
  if (typeof getComputedStyle !== "function") {
    return el.closest("[dir]")?.getAttribute("dir")?.toLowerCase() === "rtl";
  }
  return getComputedStyle(el).direction === "rtl";
}
