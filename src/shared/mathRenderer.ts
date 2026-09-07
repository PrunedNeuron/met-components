import { MATH_FONT } from "./mathConfig";

export type MathRenderResult = {
  html: string;
  /** Present only for the MathJax path - its stylesheet is adaptive
   * (grows as more math is typeset, see mathjax/engine.ts), so the caller
   * (Math.tsx) needs the current text to adopt onto its own shadow root
   * on every render. null for the KaTeX path, whose CSS is instead
   * adopted once, statically, by Math.element.ts - see that file's own
   * comment. */
  css: string | null;
};

/**
 * Single-expression LaTeX -> HTML, matching whichever engine
 * build.config.yaml's math.font selects (see mathConfig.ts) - the MathJax
 * equivalent of katex.renderToString(tex, {displayMode}), used by
 * Math.tsx for <met-math>'s literal `tex` prop.
 *
 * RichCaption.tsx has its own, separate dispatch for scanning mixed
 * prose+math caption text - that needs a different underlying primitive
 * per engine (KaTeX's auto-render contrib vs MathJax's findMath-in-scope),
 * not a single already-known expression to render, so it isn't a good
 * fit for this same function.
 *
 * Both branches are reached only via dynamic import() specifically so
 * only the ONE configured engine's code ever ships in a real build - see
 * katexStyles.ts's own header comment for why this has to be import(),
 * not a static import, to actually achieve that split.
 */
export async function renderMathToHtml(
  tex: string,
  display: boolean,
): Promise<MathRenderResult> {
  if (!MATH_FONT) {
    const katex = (await import("katex")).default;
    // throwOnError:true (unchanged from Math.tsx's previous, pre-Phase-6
    // behavior) - the caller catches this and shows its own "LaTeX
    // error: ..." UI. MathJax's own default error handling is
    // deliberately NOT symmetric with this - see mathjax/engine.ts's
    // comment on why.
    const html = katex.renderToString(tex, {
      displayMode: display,
      throwOnError: true,
    });
    return { html, css: null };
  }
  const { renderTexToHtml } = await import("./mathjax/engine");
  return renderTexToHtml(tex, display);
}
