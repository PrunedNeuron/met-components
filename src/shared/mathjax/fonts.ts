import type { MathFont } from "../mathConfig";

/**
 * Each font package ships its glyph data as real, separately-fetchable
 * woff2 files (a "static" base set every render needs, plus a "dynamic"
 * set of additional Unicode-range files fetched only if a specific
 * character actually appears - confirmed by inspecting the installed
 * @mathjax/*-font packages directly: chtml/woff2/ and chtml/dynamic/).
 * MathJax v4's own default points fontURL/dynamicPrefix at
 * cdn.jsdelivr.net - this project instead self-hosts them (this same
 * reasoning, and the same fix, already applies to KaTeX's fonts - see
 * vite.config.ts's assetsInlineLimit comment): the deploy target's base
 * path is unknown at build time (this bundle can land under any DokuWiki
 * plugin path, embedded on a page at any URL), so a fixed CDN or
 * root-relative URL is either an unwanted external runtime dependency or
 * outright wrong, while a URL computed relative to THIS chunk's own
 * import.meta.url is correct regardless of where the whole bundle is
 * deployed - the same trick every dynamic import() in this project
 * already relies on implicitly.
 *
 * vite.config.ts's copyMathJaxFontAssets plugin is what actually puts the
 * chosen font's files at dist/mathjax-fonts/<font>/{woff2,dynamic}/ -
 * see its own comment for the copy step. Every chunk this build produces
 * lives exactly one directory level under dist/ (dist/chunks/*.js - see
 * vite.config.ts's chunkFileNames), so "../mathjax-fonts/<font>/" from
 * THIS module's own import.meta.url always resolves to
 * dist/mathjax-fonts/<font>/, regardless of which exact chunk file this
 * module's compiled code ends up in.
 *
 * `moduleUrl` is deliberately read into its own variable rather than
 * passed as `new URL(..., import.meta.url)` directly - Vite recognizes
 * THAT exact literal syntactic shape as its own "reference a static
 * asset" convention and rewrites it at build time, which only works for
 * a literal string path, not a template with an interpolated variable
 * like `font` here. Given that shape anyway, it silently mangled this
 * into nonsense (confirmed by inspecting the real built chunk - it
 * produced `undefinedwoff2/mjx-ncm-zero.woff2`, a broken URL, not the
 * self-hosted path this function intends). Routing import.meta.url
 * through a plain local variable first is what keeps this ordinary,
 * unrewritten runtime code instead - a known, common workaround for this
 * exact Vite build-time-vs-runtime ambiguity.
 */
function selfHostedUrls(font: MathFont) {
  const moduleUrl = import.meta.url;
  const base = new URL(`../mathjax-fonts/${font}/`, moduleUrl).href;
  return {
    fontURL: `${base}woff2`,
    dynamicPrefix: `${base}dynamic`,
  };
}

export interface LoadedMathFont {
  // The font's ChtmlFontData subclass itself (not an instance) - passed
  // as CHTML's `fontData` option, see engine.ts. @mathjax/src's own
  // FontDataClass type varies its constructor's char/variant/delimiter
  // option shape per font package; callers here only ever pass this
  // straight through into `new CHTML({ fontData })`, never touch it
  // otherwise, so a precise type buys nothing.
  FontClass: new (
    options?: Record<string, unknown>,
  ) => unknown;
  fontURL: string;
  dynamicPrefix: string;
}

/**
 * One dynamic import() branch per font, each its own lazily-loaded chunk
 * (mirroring shared/katexStyles.ts's own reasoning for why this has to be
 * import(), not a static import, to actually code-split) - only the ONE
 * font actually selected via build.config.yaml's math.font is ever
 * fetched by a real page. The other two branches still compile (so
 * switching the config is a one-line, zero-code-change build-time
 * choice), but sit as genuinely unreached, unfetched dead code for
 * whichever font isn't selected.
 */
export async function loadMathFont(font: MathFont): Promise<LoadedMathFont> {
  const urls = selfHostedUrls(font);
  switch (font) {
    case "mathjax-newcm": {
      const { MathJaxNewcmFont } = await import(
        "@mathjax/mathjax-newcm-font/js/chtml.js"
      );
      return { FontClass: MathJaxNewcmFont, ...urls };
    }
    case "mathjax-stix2": {
      const { MathJaxStix2Font } = await import(
        "@mathjax/mathjax-stix2-font/js/chtml.js"
      );
      return { FontClass: MathJaxStix2Font, ...urls };
    }
    case "mathjax-fira": {
      const { MathJaxFiraFont } = await import(
        "@mathjax/mathjax-fira-font/js/chtml.js"
      );
      return { FontClass: MathJaxFiraFont, ...urls };
    }
  }
}
