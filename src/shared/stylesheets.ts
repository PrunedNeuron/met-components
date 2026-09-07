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

/**
 * Like getSheet, but for content that legitimately CHANGES after first
 * creation - MathJax's CHTML output stylesheet is adaptive: it only
 * contains rules for the character/font variants actually typeset SO FAR,
 * and grows as more (previously-unseen) math is rendered anywhere on the
 * page (see src/shared/mathjax/engine.ts). getSheet's cache-once semantics
 * would freeze it at whatever it looked like the first time any component
 * called it, silently missing rules for anything typeset afterward.
 *
 * Deliberately mutates the SAME CSSStyleSheet object in place
 * (replaceSync again) rather than creating a new one each call: every
 * shadow root that has already adopted it via adoptedStyleSheets sees the
 * update automatically (adoption is by reference), so callers only need
 * to add it to that array once (see the `!includes` check pattern used
 * for getSheet's sheets) and this function's later calls need no
 * corresponding re-adoption.
 */
export function updateSheet(key: string, css: string): CSSStyleSheet {
  let sheet = cache.get(key);
  if (!sheet) {
    sheet = new CSSStyleSheet();
    cache.set(key, sheet);
  }
  sheet.replaceSync(css);
  return sheet;
}

/**
 * Adds `sheet` to `node`'s shadow root (a no-op if it's already there, or
 * if `node` isn't inside a shadow root at all - e.g. the lightbox's
 * portaled-to-document.body content, which gets its math CSS a different
 * way, see RichCaption.tsx and mathjax/engine.ts's own comments). Was
 * previously written out individually in RichCaption.tsx and Math.tsx -
 * identical logic, now shared once.
 */
export function adoptIntoShadowRoot(node: Node, sheet: CSSStyleSheet): void {
  const root = node.getRootNode();
  if (!(root instanceof ShadowRoot)) return;
  if (!root.adoptedStyleSheets.includes(sheet)) {
    root.adoptedStyleSheets = [...root.adoptedStyleSheets, sheet];
  }
}
