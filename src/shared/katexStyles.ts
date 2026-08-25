// Imported via ?inline so the fonts KaTeX needs get base64-embedded into
// this string at build time (verified empirically - see project notes).
// This is the ONLY place katex's CSS is imported anywhere in the project.
//
// IMPORTANT: this is a caching FUNCTION, not a plain re-exported constant.
// A trivial `export { katexCss }` re-export was empirically found to get
// duplicated by Rollup's scope-hoisting in this IIFE build - each importer
// ended up with its own copy of the ~1.5MB embedded font payload instead
// of sharing one. Wrapping it in a real function with a closure variable
// prevents that duplication (verified: font payload appears exactly once
// in the built bundle regardless of how many components call this).
import css from "katex/dist/katex.min.css?inline";

let cached: string | null = null;

export function getKatexCss(): string {
  if (cached === null) cached = css;
  return cached;
}
