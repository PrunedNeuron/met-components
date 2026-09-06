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
// Two access patterns, for two different consumers:
// - loadKatexCss(): the async entry point. Components call this from an
//   effect once they've detected (via mightContainMath) that a caption
//   might need it.
// - getCachedKatexCss(): a synchronous, non-blocking peek at whatever's
//   already loaded (or null). Exists because LightboxPortal's `css` prop
//   is built via synchronous string concatenation during render (it
//   can't await a promise mid-render) - by the time the lightbox is
//   actually opened, the on-page caption has almost always already
//   triggered loadKatexCss() first, so the cached value is normally
//   already available synchronously here too.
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

export function getCachedKatexCss(): string {
  return cached ?? "";
}
