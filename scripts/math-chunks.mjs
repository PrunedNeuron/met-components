// The one definition of "which built chunk belongs to which math engine",
// shared by check-bundle-size.mjs (isolation and budget exemptions) and
// prune-unused-math-engine.mjs (deleting the unselected engine's chunks),
// which used to keep separate copies of these markers and filename
// patterns that could silently drift apart.

// Content markers proving a chunk actually contains ONE of the two math
// rendering engines' own code/data (see build.config.yaml's math.font and
// shared/mathRenderer.ts) - confirmed by inspecting real built chunks for
// each engine directly. Content-based, not just filename-based: several
// MathJax-related source files coincidentally share a basename (chtml.js
// appears both in @mathjax/src's own CHTML output jax and inside every
// font package's own module), so multiple DISTINCT chunks all end up
// literally named "chtml-<hash>.js" - a filename-prefix check alone would
// silently miss some of them.
export const KATEX_MARKER = "KaTeX_Main-Regular";

// `mjx-container` is deliberately referenced by our own rendering code when
// locating MathJax's rendered DOM output. It can therefore legitimately appear
// in ordinary shared chunks and is NOT proof that MathJax's engine payload was
// bundled there.
//
// Actual MathJax payload chunks contain many other `mjx-*` selectors/identifiers,
// so treat `mjx-*` as an engine-payload signature only when it is not the one
// public element name our application code intentionally references.
export const MATHJAX_PAYLOAD_MARKER = /mjx-(?!container\b)/;

// Filename fallbacks: the bare KaTeX JS library chunk (katex.min-*.js)
// carries neither content marker (no CSS/font data, just
// renderToString), and MathJax's engine/font modules are named after
// their sources.
const KATEX_FILE = /^(katex|auto-render)/;
const MATHJAX_FILE = /^(engine|chtml|FontData)/;

/**
 * True when a chunk's name marks it as part of either math engine.
 * @param {string} file
 */
export function looksMathRelated(file) {
  return KATEX_FILE.test(file) || MATHJAX_FILE.test(file);
}

/**
 * True when a chunk's content carries either engine's payload.
 * @param {string} content
 */
export function hasMathEnginePayload(content) {
  return content.includes(KATEX_MARKER) || MATHJAX_PAYLOAD_MARKER.test(content);
}

/**
 * "katex" | "mathjax" | "ambiguous" (matches both - never pruned) |
 * "unrelated", from a chunk's file name and content.
 * @param {string} file
 * @param {string} content
 * @returns {"katex" | "mathjax" | "ambiguous" | "unrelated"}
 */
export function classifyMathChunk(file, content) {
  const isKatex = content.includes(KATEX_MARKER) || KATEX_FILE.test(file);
  const isMathJax =
    MATHJAX_PAYLOAD_MARKER.test(content) || MATHJAX_FILE.test(file);
  if (isKatex && isMathJax) return "ambiguous";
  if (isKatex) return "katex";
  if (isMathJax) return "mathjax";
  return "unrelated";
}

/**
 * The chunk files (by name) a built module imports STATICALLY - loaded the
 * moment it is. Dynamic `import("./x.js")` calls are excluded: those are
 * only fetched when that code path runs (and the unselected engine's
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
