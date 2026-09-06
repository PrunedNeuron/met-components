/**
 * A single parsed CSSStyleSheet per unique CSS string, cached at module
 * scope so N instances of a component (N shadow roots) share ONE parsed
 * stylesheet via `shadowRoot.adoptedStyleSheets`, rather than each
 * instance injecting and re-parsing its own `<style>` tag. Confirmed via
 * MDN as the standard, browser-recommended pattern for exactly this case
 * (a component library with many instances of shared styles) - a single
 * `CSSStyleSheet` can be adopted by multiple shadow roots at once, and
 * the browser parses its CSS text exactly once regardless of how many
 * roots adopt it.
 *
 * Keyed by a short, caller-provided string (e.g. "figure-base", "figure")
 * rather than the CSS text itself - comparing potentially-large CSS
 * strings for a cache lookup on every single component mount would be
 * needless work; the caller already knows which named stylesheet it
 * wants.
 */
const cache = new Map<string, CSSStyleSheet>();

export function getSheet(key: string, css: string): CSSStyleSheet {
  let sheet = cache.get(key);
  if (!sheet) {
    sheet = new CSSStyleSheet();
    sheet.replaceSync(css);
    cache.set(key, sheet);
  }
  return sheet;
}
