// The one definition of "which built chunk belongs to the MathJax engine",
// shared by check-bundle-size.mjs (isolation and budget exemptions) and
// prune-unused-math-fonts.mjs.

// Content-based, not just filename-based: several MathJax-related source
// files share a basename (chtml.js appears both in @mathjax/src's CHTML
// output jax and inside every font package's own module), so multiple
// DISTINCT chunks end up named "chtml-<hash>.js".

// `mjx-container` is deliberately referenced by our own rendering code when
// locating MathJax's rendered DOM output. It can therefore legitimately appear
// in ordinary shared chunks and is NOT proof that MathJax's engine payload was
// bundled there.
//
// Actual MathJax payload chunks contain many other `mjx-*` selectors/identifiers,
// so treat `mjx-*` as an engine-payload signature only when it is not the one
// public element name our application code intentionally references.
const MATHJAX_PAYLOAD_MARKER = /mjx-(?!container\b)/;

// MathJax's engine/font modules are named after their sources.
const MATHJAX_FILE = /^(engine|chtml|FontData)/;

/**
 * True when a chunk's name marks it as part of the math engine.
 * @param {string} file
 */
export function looksMathRelated(file) {
  return MATHJAX_FILE.test(file);
}

/**
 * True when a chunk's content carries the math engine's payload.
 * @param {string} content
 */
export function hasMathEnginePayload(content) {
  return MATHJAX_PAYLOAD_MARKER.test(content);
}

/**
 * "mathjax" | "unrelated", from a chunk's file name and content.
 * @param {string} file
 * @param {string} content
 * @returns {"mathjax" | "unrelated"}
 */
export function classifyMathChunk(file, content) {
  return MATHJAX_PAYLOAD_MARKER.test(content) || MATHJAX_FILE.test(file)
    ? "mathjax"
    : "unrelated";
}

/**
 * The chunk files (by name) a built module imports STATICALLY - loaded the
 * moment it is. Dynamic `import("./x.js")` calls are excluded: those are
 * only fetched when that code path runs (and an unselected font's
 * branch never does).
 * @param {string} content
 * @returns {Set<string>}
 */
export function staticChunkImports(content) {
  const imports = new Set();
  for (const m of content.matchAll(
    /\b(?:from|import)\s*["']\.\/(?:chunks\/)?([^"'/]+\.js)["']/g,
  )) {
    imports.add(m[1]);
  }
  return imports;
}
