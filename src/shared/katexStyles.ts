// KaTeX's CSS carries its embedded font payload (~1.4MB), so this must be
// a dynamic import(), not a static one: a static import is bundled
// regardless of whether it's ever used at runtime, while import() lets
// the bundler split it into its own chunk fetched only when a caption
// actually needs it (detected via mightContainMath). Cached at module
// scope so every caller on the page shares one fetch/parse.
let cached: string | null = null;
let pending: Promise<string> | null = null;

export async function loadKatexCss(): Promise<string> {
  if (cached !== null) return cached;
  if (!pending) {
    pending = import("katex/dist/katex.min.css?inline").then(
      (mod) => {
        cached = mod.default;
        return cached;
      },
      (err: unknown) => {
        // Not cached: a dropped connection must not leave every later
        // caption on the page unable to load the stylesheet.
        pending = null;
        throw err;
      },
    );
  }
  return pending;
}
