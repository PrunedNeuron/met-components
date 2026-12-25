import * as DynamicFonts from "@mathjax/src/mjs/output/chtml/DynamicFonts.js";
import * as Direction from "@mathjax/src/mjs/output/common/Direction.js";
import type { MathFont } from "../mathConfig";

/**
 * Each font package ships woff2 glyph data under chtml/woff2/ (a static
 * base set) and chtml/dynamic/ (fetched only if a specific Unicode range
 * appears). Self-hosted rather than MathJax's own jsdelivr CDN default,
 * because the deploy
 * base path is unknown at build time, so a URL relative to this chunk's
 * own `import.meta.url` is what resolves correctly regardless of where
 * the bundle ends up. `vite.config.ts`'s mathjaxFontAssets plugin copies
 * the selected font's files to `dist/mathjax-fonts/<font>/`.
 *
 * `moduleUrl` is read into its own variable rather than passed as
 * `new URL(..., import.meta.url)` directly: Vite rewrites that exact
 * literal shape as a static asset reference at build time, which only
 * works for a literal string, not a template with an interpolated `font`
 * variable - given that shape anyway, it silently produced a broken URL.
 * Routing through a plain variable first keeps this ordinary runtime code.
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
  // The font's ChtmlFontData subclass itself (not an instance), passed as
  // CHTML's `fontData` option (see engine.ts) - never touched otherwise,
  // so a more precise type than this buys nothing.
  FontClass: new (
    options?: Record<string, unknown>,
  ) => unknown;
  fontURL: string;
  dynamicPrefix: string;
}

/**
 * MathJax's `asyncLoad` for the font's dynamic glyph files (Cyrillic, Greek
 * and script letters outside the base set, ...): each is an ES module whose
 * default export takes the parts of MathJax's combined-bundle namespace the
 * file reads (see `dynamicFontModule` in vite.config.ts) and registers its
 * glyphs on the font class.
 */
export function dynamicFontLoader(
  font: MathFont,
  FontClass: LoadedMathFont["FontClass"],
): (url: string) => Promise<void> {
  const MathJax = {
    _: {
      output: {
        chtml: { DynamicFonts },
        common: { Direction },
        fonts: {
          [font]: { chtml_ts: { [FONT_CLASS_NAMES[font]]: FontClass } },
        },
      },
    },
  };
  return async (url) => {
    const module = (await import(/* @vite-ignore */ url)) as {
      default: (namespace: typeof MathJax) => void;
    };
    module.default(MathJax);
  };
}

/** The names the dynamic files look the font class up by. */
const FONT_CLASS_NAMES: Record<MathFont, string> = {
  "mathjax-newcm": "MathJaxNewcmFont",
  "mathjax-stix2": "MathJaxStix2Font",
  "mathjax-fira": "MathJaxFiraFont",
};

/**
 * One dynamic import() branch per font, each its own lazily-loaded chunk -
 * only the font actually selected via build.config.yaml's math.font is
 * ever fetched by a real page; the other branches compile but stay
 * unreached, so switching the config is a zero-code-change build choice.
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
