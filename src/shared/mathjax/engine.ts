// MathJax v4's "direct/modular" API (@mathjax/src) - deliberately NOT the
// "combined component" bundles (tex-chtml.js etc.), which are designed to
// self-configure from a global `window.MathJax = {...}` object set before
// a <script> tag loads them. This project has no such script tag (or any
// global config surface) - everything is bundled via Vite and reached
// through dynamic import() - and, more importantly, the combined bundles
// don't expose a clean way to get the generated stylesheet back as a
// plain string for adoption onto a Shadow DOM root the way this project's
// KaTeX integration already does (see shared/katexStyles.ts). The direct
// API gives exactly that: adaptor.cssText(chtml.styleSheet(document)).
//
// Every fact this file relies on about the direct API's actual behavior
// (option names, method signatures, the exact findMath/reset/renderPromise
// recipe below) was confirmed by installing @mathjax/src and its font
// packages and reading the real compiled source directly - MathJax v4's
// public docs site was unreachable from this environment, and secondhand
// summaries of it were incomplete/inconsistent on several of these
// details. See PROJECT_PLAN.md's Phase 6 section for specifics worth
// knowing if this ever needs revisiting against a newer MathJax version.
import { browserAdaptor } from "@mathjax/src/mjs/adaptors/browserAdaptor.js";
import { RegisterHTMLHandler } from "@mathjax/src/mjs/handlers/html.js";
import { TeX } from "@mathjax/src/mjs/input/tex.js";
// Side-effect-only imports: each registers a TeX macro package with the
// shared Configuration registry that `new TeX({packages: [...]})` below
// looks up by name. Matches the package set MathJax's own direct-API
// examples use - base (core TeX), ams (\mathbb, \substack, align-like
// environments - common in scientific captions), newcommand (lets an
// author define a macro with \newcommand inside their own LaTeX),
// noundefined (renders an unknown control sequence as visible red text
// instead of failing the whole expression - a safety net, not a feature
// anyone needs to invoke deliberately).
import "@mathjax/src/mjs/input/tex/ams/AmsConfiguration.js";
import "@mathjax/src/mjs/input/tex/base/BaseConfiguration.js";
import "@mathjax/src/mjs/input/tex/newcommand/NewcommandConfiguration.js";
import "@mathjax/src/mjs/input/tex/noundefined/NoUndefinedConfiguration.js";
import { mathjax } from "@mathjax/src/mjs/mathjax.js";
import { CHTML } from "@mathjax/src/mjs/output/chtml.js";
import { MATH_FONT } from "../mathConfig";
import { loadMathFont } from "./fonts";

type Engine = {
  document: ReturnType<typeof mathjax.document>;
  adaptor: ReturnType<typeof browserAdaptor>;
  chtml: CHTML<HTMLElement, Text, Document>;
};

let enginePromise: Promise<Engine> | null = null;

/**
 * Lazily builds ONE shared MathDocument (+ its TeX input, CHTML output,
 * and DOM adaptor) for the whole page, mirroring katexStyles.ts's
 * module-scope singleton pattern. Unlike KaTeX (a pure string-in,
 * string-out function with no notion of "a document"), MathJax's CHTML
 * output is stateful and ADAPTIVE: its stylesheet only contains rules for
 * character/font variants actually typeset SO FAR, and grows as more
 * (previously unseen) math is rendered anywhere on the page. Sharing one
 * document/output instance across every <met-math> and every caption is
 * what makes that growth cumulative and correct instead of each instance
 * starting from a blank, incomplete stylesheet of its own.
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
      packages: ["base", "ams", "newcommand", "noundefined"],
      // MathJax's own default `inlineMath` is `[['\\(', '\\)']]` only -
      // confirmed by reading FindTeX.js directly, NOT `$...$` the way
      // KaTeX's auto-render (and this project's existing
      // mightContainMath() heuristic, and every caption already authored
      // against it) assumes. Adding `$...$` here is what keeps existing
      // captions working unchanged; `$$...$$`/`\[...\]` for display math
      // are already MathJax's own defaults.
      inlineMath: [
        ["$", "$"],
        ["\\(", "\\)"],
      ],
      // Left at MathJax's own default `formatError` deliberately (not
      // overridden to throw): it renders a visible inline error node
      // instead of throwing, so one bad expression inside a caption's
      // mixed prose+math can't take down the rest of that caption's
      // rendering - the same graceful-degradation goal KaTeX's
      // auto-render gets via throwOnError:false. <met-math>'s own
      // single-expression case (Math.tsx) accepts this same behavior
      // rather than maintaining a second, differently-configured TeX
      // instance just to get a custom error UI back - see Math.tsx's own
      // comment for the tradeoff.
    });

    const chtml = new CHTML<HTMLElement, Text, Document>({
      fontData: font.FontClass,
      fontURL: font.fontURL,
      dynamicPrefix: font.dynamicPrefix,
      // CHTML's own already-existing default (confirmed in chtml.js) -
      // spelled out explicitly here anyway since it's the entire reason
      // this migration exists: auto-scales math to match the surrounding
      // text's ex-height, giving pixel-perfect baseline alignment with
      // Inter without any manual --met-math-size tweaking.
      matchFontHeight: true,
    });

    const document = mathjax.document(window.document, {
      InputJax: tex,
      OutputJax: chtml,
    });

    // Primes the CHTML stylesheet's real attachment to document.head
    // ONCE, up front, with zero math typeset yet (updateDocument() is a
    // no-op beyond that when this.math is still empty). Without this,
    // whichever of renderTexToHtml/renderMathInScope happens to run
    // FIRST on a fresh page decides whether this works at all:
    // renderMathInScope's renderPromise() already calls updateDocument()
    // as part of its normal pipeline (attaching the stylesheet as a
    // side effect), but renderTexToHtml's convertPromise() deliberately
    // bypasses that whole pipeline (see its own comment) and never
    // attaches anything - so adaptor.cssText() below, which reads
    // node.sheet.cssRules directly (confirmed in @mathjax/src's own
    // HTMLAdaptor.cssText()), crashes on a still-detached node's null
    // `.sheet` if a <met-math> instance is the first thing on the page
    // to render, before any caption ever has. Confirmed via a real
    // browser repro (a standalone <met-math> as the very first math
    // content on the page) that this exact crash occurs without this
    // line, and is fixed by it.
    document.updateDocument();

    return { document, adaptor, chtml };
  })();
  return enginePromise;
}

/**
 * Kicks off the (nontrivial - TeX/CHTML setup plus the configured font's
 * own module) one-time engine setup ahead of time, without rendering
 * anything - the MathJax equivalent of useMathPreload.ts's KaTeX-mode
 * loadKatexCss() call. Callers don't need the result; they call this
 * purely so the first REAL render (whenever a caption or <met-math>
 * actually mounts) doesn't pay this setup cost cold.
 */
export function warmUpEngine(): Promise<void> {
  return ensureEngine().then(() => undefined);
}

/** Current cumulative CSS for whatever math has been typeset SO FAR across
 * the whole page - see ensureEngine's own comment on why this grows over
 * time rather than being fixed up front the way KaTeX's CSS is. */
function currentCss(engine: Engine): string {
  return engine.adaptor.cssText(engine.chtml.styleSheet(engine.document));
}

/**
 * Renders ONE already-known LaTeX expression to an HTML string - the
 * MathJax equivalent of katex.renderToString(tex, {displayMode}), used by
 * Math.tsx. Returns the updated cumulative CSS alongside the HTML so
 * callers never need a separate call to learn about newly-loaded font
 * variants this specific expression introduced.
 */
export async function renderTexToHtml(
  tex: string,
  display: boolean,
): Promise<{ html: string; css: string }> {
  const engine = await ensureEngine();
  const node = await engine.document.convertPromise(tex, { display });
  return {
    html: engine.adaptor.outerHTML(node as HTMLElement),
    css: currentCss(engine),
  };
}

/**
 * Scans `el` for math delimiters and typesets them in place - the MathJax
 * equivalent of katex/contrib/auto-render's renderMathInElement(el, ...),
 * used by RichCaption.tsx for freeform caption HTML that mixes prose and
 * math. Returns the updated cumulative CSS for the caller to adopt.
 *
 * The clearMathItemsWithin/options.elements/reset/renderPromise sequence
 * below is not an invented recipe - it is the exact sequence MathJax's
 * own combined-component bundles use internally for their
 * MathJax.typesetPromise(elements) convenience function (confirmed by
 * reading @mathjax/src's compiled components/mjs/startup.js directly).
 * Doing it by hand here is what lets this run against OUR shared
 * document/CHTML instance (needed for the cumulative-stylesheet
 * behavior above) instead of a second, component-bundle-managed one.
 *
 * Wrapping the whole sequence inside document.whenReady() - rather than
 * mutating document.options.elements before calling it - matters for
 * correctness, not just style: whenReady() chains onto the document's own
 * internal promise queue, serializing calls that share this same
 * document (every renderMathInScope/renderTexToHtml call on the page).
 * Mutating options.elements outside that queue would let two overlapping
 * calls race and clobber each other's target element.
 */
export async function renderMathInScope(el: HTMLElement): Promise<string> {
  const engine = await ensureEngine();
  await engine.document.whenReady(async () => {
    engine.document.clearMathItemsWithin([el]);
    engine.document.options.elements = [el];
    engine.document.reset();
    await engine.document.renderPromise();
  });
  return currentCss(engine);
}
