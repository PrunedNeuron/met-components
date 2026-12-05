// MathJax v4's "direct/modular" API (@mathjax/src), not the "combined
// component" bundles (tex-chtml.js etc.): those self-configure from a
// global `window.MathJax = {...}` set before a <script> tag loads them,
// which has no equivalent in a Vite-bundled, dynamic-import()-based setup,
// and don't expose the generated stylesheet as a plain string the way
// this project's KaTeX integration needs for Shadow DOM adoption. The
// direct API gives exactly that: adaptor.cssText(chtml.styleSheet(document)).
import { browserAdaptor } from "@mathjax/src/mjs/adaptors/browserAdaptor.js";
import { RegisterHTMLHandler } from "@mathjax/src/mjs/handlers/html.js";
import { TeX } from "@mathjax/src/mjs/input/tex.js";
// Side-effect imports registering the TeX macro packages `new
// TeX({packages: [...]})` below looks up by name: base (core TeX), ams
// (\mathbb, align-like environments), newcommand (author-defined macros),
// configmacros (the `macros` option, site-wide macros from build.config.yaml),
// noundefined (renders an unknown control sequence as visible red text
// instead of failing the whole expression).
import "@mathjax/src/mjs/input/tex/ams/AmsConfiguration.js";
import "@mathjax/src/mjs/input/tex/base/BaseConfiguration.js";
import "@mathjax/src/mjs/input/tex/configmacros/ConfigMacrosConfiguration.js";
import "@mathjax/src/mjs/input/tex/newcommand/NewcommandConfiguration.js";
import "@mathjax/src/mjs/input/tex/noundefined/NoUndefinedConfiguration.js";
import { STATE } from "@mathjax/src/mjs/core/MathItem.js";
import { SerializedMmlVisitor } from "@mathjax/src/mjs/core/MmlTree/SerializedMmlVisitor.js";
import { mathjax } from "@mathjax/src/mjs/mathjax.js";
import { CHTML } from "@mathjax/src/mjs/output/chtml.js";
import { MATH_FONT, MATH_MACROS } from "../mathConfig";
import { loadMathFont } from "./fonts";

type Engine = {
  document: ReturnType<typeof mathjax.document>;
  adaptor: ReturnType<typeof browserAdaptor>;
  chtml: CHTML<HTMLElement, Text, Document>;
};

let enginePromise: Promise<Engine> | null = null;

const mmlVisitor = new SerializedMmlVisitor();

/**
 * Lazily builds one shared MathDocument (+ TeX input, CHTML output, DOM
 * adaptor) for the whole page. Unlike KaTeX's pure string-in/string-out
 * render, MathJax's CHTML output is stateful and adaptive - its
 * stylesheet only contains rules for character/font variants typeset so
 * far, growing as more math renders anywhere on the page. Sharing one
 * instance across every `<met-math>` and caption makes that growth
 * cumulative instead of each starting from an incomplete stylesheet.
 */
function ensureEngine(): Promise<Engine> {
  if (enginePromise) return enginePromise;
  enginePromise = (async () => {
    if (!MATH_FONT) {
      throw new Error(
        "mathjax/engine.ts loaded with build.config.yaml's math.font set to null - this module should never be reached in that configuration (see mathConfig.ts's USING_MATHJAX).",
      );
    }
    const font = await loadMathFont(MATH_FONT);

    const adaptor = browserAdaptor();
    RegisterHTMLHandler(adaptor);

    const tex = new TeX<HTMLElement, Text, Document>({
      packages: ["base", "ams", "newcommand", "configmacros", "noundefined"],
      // Site-wide macros (build.config.yaml math.macros). No `\\require`,
      // `html` or `unicode` package is loaded, so nothing an expression
      // writes can pull in code, URLs or styles.
      macros: MATH_MACROS,
      // Bounds author-defined recursion / runaway input.
      maxMacros: 1000,
      maxBuffer: 5 * 1024,
      // MathJax's own default inlineMath is `\(...\)` only, not `$...$` -
      // added here to keep existing captions (authored against KaTeX's
      // auto-render, and this project's mightContainMath() heuristic)
      // working unchanged. `$$...$$`/`\[...\]` are already MathJax's
      // display-math defaults.
      inlineMath: [
        ["$", "$"],
        ["\\(", "\\)"],
      ],
      // formatError left at its default (renders a visible inline error
      // node rather than throwing), so one bad expression in a caption's
      // mixed prose+math can't take down the rest of it.
    });

    const chtml = new CHTML<HTMLElement, Text, Document>({
      fontData: font.FontClass,
      fontURL: font.fontURL,
      dynamicPrefix: font.dynamicPrefix,
      // Auto-scales math to match the surrounding text's ex-height -
      // pixel-perfect baseline alignment with no manual size tuning.
      matchFontHeight: true,
    });

    const document = mathjax.document(window.document, {
      InputJax: tex,
      OutputJax: chtml,
    });

    // Attaches the CHTML stylesheet to document.head once, up front, with
    // nothing typeset yet. Without this, a standalone <met-math> being the
    // first math on the page crashes: renderTexToHtml's convertPromise()
    // never attaches the stylesheet itself (unlike renderMathInScope's
    // renderPromise()), so adaptor.cssText() reads a still-detached node's
    // null `.sheet`.
    document.updateDocument();

    return { document, adaptor, chtml };
  })();
  return enginePromise;
}

/**
 * Kicks off the one-time engine setup (TeX/CHTML init plus the configured
 * font module) ahead of time, without rendering anything - so the first
 * real render doesn't pay this cost cold. The MathJax counterpart to
 * useMathPreload.ts's KaTeX-mode loadKatexCss() call.
 */
export function warmUpEngine(): Promise<void> {
  return ensureEngine().then(() => undefined);
}

/** Cumulative CSS for whatever math has been typeset so far on the page. */
function currentCss(engine: Engine): string {
  return engine.adaptor.cssText(engine.chtml.styleSheet(engine.document));
}

/**
 * Renders one LaTeX expression to an HTML string - the MathJax
 * counterpart to `katex.renderToString(tex, {displayMode})`, used by
 * Math.tsx. Returns the updated cumulative CSS alongside the HTML, plus
 * the same expression as serialized MathML (the screen-reader/crawler
 * alternative to the visual CHTML glyphs, which carry no semantics).
 *
 * The MathML comes from a second, compile-only pass (`end: STATE.CONVERT`
 * stops after TeX -> MathML tree, before CHTML typesetting) - TeX parsing
 * is cheap next to typesetting, and it avoids pulling in MathJax's
 * assistive-mml handler, which only attaches to whole-document renders.
 */
export async function renderTexToHtml(
  tex: string,
  display: boolean,
): Promise<{
  html: string;
  css: string;
  mathml: string;
  error: string | null;
}> {
  const engine = await ensureEngine();
  const node = await engine.document.convertPromise(tex, { display });
  const root = engine.document.convert(tex, { display, end: STATE.CONVERT });
  const mathml = mmlVisitor.visitTree(
    root as Parameters<typeof mmlVisitor.visitTree>[0],
  );
  return {
    html: engine.adaptor.outerHTML(node as HTMLElement),
    css: currentCss(engine),
    mathml,
    error: mathmlError(mathml),
  };
}

/**
 * Scans `el` for math delimiters and typesets them in place - the MathJax
 * counterpart to katex/contrib/auto-render's `renderMathInElement`, used
 * by RichCaption.tsx for caption HTML mixing prose and math. Returns the
 * updated cumulative CSS, or `null` without touching `el` when
 * `isCurrent()` is false by the time the queued render runs.
 *
 * The clearMathItemsWithin/options.elements/reset/renderPromise sequence
 * mirrors what MathJax's own combined bundles do internally for
 * `typesetPromise`, run by hand here so it targets this file's shared
 * document/CHTML instance instead of a second, bundle-managed one.
 * Wrapped in `document.whenReady()` rather than mutating
 * `options.elements` directly: that chains onto the document's internal
 * promise queue, serializing overlapping calls that share this document
 * so they can't race and clobber each other's target element.
 */
export async function renderMathInScope(
  el: HTMLElement,
  isCurrent: () => boolean = () => true,
): Promise<string | null> {
  const engine = await ensureEngine();
  let obsolete = false;
  await engine.document.whenReady(async () => {
    // Checked when this queued call actually runs, not when it was made:
    // the content may have been replaced while the engine loaded or an
    // earlier render held the queue.
    if (!isCurrent()) {
      obsolete = true;
      return;
    }
    engine.document.clearMathItemsWithin([el]);
    engine.document.options.elements = [el];
    engine.document.reset();
    await engine.document.renderPromise();
  });
  return obsolete ? null : currentCss(engine);
}

/**
 * MathJax renders a TeX mistake as an `<merror>` node instead of throwing;
 * pulls its message out so callers can report it like the KaTeX path's
 * thrown errors. Null when the expression is valid.
 */
export function mathmlError(mathml: string): string | null {
  if (!mathml.includes("<merror")) return null;
  const message = /data-mjx-error="([^"]*)"/.exec(mathml)?.[1];
  return message
    ? message.replace(/&quot;/g, '"').replace(/&amp;/g, "&")
    : "Invalid LaTeX";
}
