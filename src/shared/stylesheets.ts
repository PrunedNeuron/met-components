/**
 * A single parsed CSSStyleSheet per unique CSS string, cached at module
 * scope so every shadow root shares one parsed stylesheet via
 * `adoptedStyleSheets` instead of each instance injecting and
 * re-parsing its own `<style>` tag. Keyed by a short, caller-provided
 * string (e.g. "figure-base") rather than the CSS text itself, to avoid
 * comparing large strings on every mount.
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
 * Like getSheet, but for content that legitimately changes after first
 * creation - MathJax's CHTML stylesheet is adaptive, growing as more math
 * renders anywhere on the page (see mathjax/engine.ts). Mutates the same
 * CSSStyleSheet object in place (replaceSync again) rather than creating
 * a new one, so every shadow root that already adopted it sees the
 * update automatically (adoption is by reference) with no re-adoption
 * needed.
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
 * Adds `sheet` to `node`'s shadow root - a no-op if it's already there,
 * or if `node` isn't inside a shadow root at all. Shared by RichCaption.tsx
 * and Math.tsx.
 */
export function adoptIntoShadowRoot(node: Node, sheet: CSSStyleSheet): void {
  const root = node.getRootNode();
  if (!(root instanceof ShadowRoot)) return;
  if (!root.adoptedStyleSheets.includes(sheet)) {
    root.adoptedStyleSheets = [...root.adoptedStyleSheets, sheet];
  }
}
