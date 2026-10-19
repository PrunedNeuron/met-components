/**
 * A single parsed CSSStyleSheet per unique CSS string, cached at module
 * scope so every shadow root shares one parsed stylesheet via
 * `adoptedStyleSheets` instead of each instance injecting and
 * re-parsing its own `<style>` tag. Keyed by a short, caller-provided
 * string (e.g. "figure-base") rather than the CSS text itself, to avoid
 * comparing large strings on every mount.
 */
const cache = new Map<string, CSSStyleSheet>();

/** The cached sheet for `key`, if one was already created. */
export function peekSheet(key: string): CSSStyleSheet | undefined {
  return cache.get(key);
}

export function getSheet(key: string, css: string): CSSStyleSheet {
  let sheet = cache.get(key);
  if (!sheet) {
    sheet = new CSSStyleSheet();
    sheet.replaceSync(css);
    cache.set(key, sheet);
  }
  return sheet;
}

/** The CSS text each updateSheet() sheet was last parsed from. */
const parsedCss = new Map<string, string>();

/**
 * Like getSheet, but for content that legitimately changes after first
 * creation - MathJax's CHTML stylesheet is adaptive, growing as more math
 * renders anywhere on the page (see mathjax/engine.ts). Mutates the same
 * CSSStyleSheet object in place (replaceSync again) rather than creating
 * a new one, so every shadow root that already adopted it sees the
 * update automatically (adoption is by reference) with no re-adoption
 * needed.
 *
 * Re-parses only when the text actually changed: every typeset reports
 * the whole cumulative CSS, which is usually identical to the previous
 * report, and a redundant replaceSync() still re-parses the sheet and
 * invalidates style in every root that adopted it.
 */
export function updateSheet(key: string, css: string): CSSStyleSheet {
  let sheet = cache.get(key);
  if (!sheet) {
    sheet = new CSSStyleSheet();
    cache.set(key, sheet);
  }
  if (parsedCss.get(key) !== css) {
    sheet.replaceSync(css);
    parsedCss.set(key, css);
  }
  return sheet;
}

/**
 * Adds `sheet` to the shadow root (or, for light-DOM content, the
 * document) `node` lives in - a no-op if it's already there. Shared by
 * RichCaption.tsx and Math.tsx.
 */
export function adoptIntoShadowRoot(node: Node, sheet: CSSStyleSheet): void {
  let root = node.getRootNode();
  // Light-DOM components (no shadow root, e.g. `<met-table>`) live in the
  // document itself, so their math CSS must be adopted there - also while
  // detached, so content typeset off-page is styled once it is reinserted.
  if (!(root instanceof ShadowRoot) && !(root instanceof Document)) {
    if (!node.ownerDocument) return;
    root = node.ownerDocument;
  }
  const target = root as ShadowRoot | Document;
  if (!Array.isArray(target.adoptedStyleSheets)) return;
  if (!target.adoptedStyleSheets.includes(sheet)) {
    target.adoptedStyleSheets = [...target.adoptedStyleSheets, sheet];
  }
}
