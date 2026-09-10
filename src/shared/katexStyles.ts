// KaTeX's CSS carries its embedded font payload (verified empirically -
// see below) - roughly 1.4MB, the single largest contributor to this
// project's bundle size before this file existed in its lazy form. A
// caption containing zero math should never pay that cost at all, which
// is why this is a genuinely LAZY (dynamic import), not just a
// conditionally-rendered, module: a `<style>{cssString}</style>` that
// only sometimes RENDERS still means the STRING itself (and its embedded
// fonts) were already downloaded as part of the surrounding bundle,
// since a static `import` at the top of a module is resolved and
// bundled regardless of whether the imported value is ever used at
// runtime. `import()` (dynamic) is what actually lets the bundler split
// this into its own chunk, fetched only when loadKatexCss() is first
// called.
//
// The single async entry point - components call this from an effect once
// they've detected (via mightContainMath) that a caption might need it.
// Cached at module scope so N callers across the page (an on-page caption,
// a <met-math>, the lightbox's own copy of a caption) share ONE fetch/
// parse of the ~1.4MB stylesheet, however many of them ask for it.
//
// Used to also export getCachedKatexCss(), a synchronous peek at whatever
// was already loaded - Lightbox.tsx needed it because its CSS, portaled to
// document.body, was built via synchronous string concatenation during
// render (it couldn't await a promise mid-render). Phase 7's native
// <dialog> migration removed that portal entirely - the lightbox is a
// normal shadow-root descendant now, so its caption gets KaTeX's CSS the
// same way an on-page caption always has (RichCaption's own effect awaits
// this function directly and adopts the result - see RichCaption.tsx),
// with nothing left needing a synchronous read.
let cached: string | null = null;
let pending: Promise<string> | null = null;

export async function loadKatexCss(): Promise<string> {
  if (cached !== null) return cached;
  if (!pending) {
    pending = import("katex/dist/katex.min.css?inline").then((mod) => {
      cached = mod.default;
      return cached;
    });
  }
  return pending;
}
