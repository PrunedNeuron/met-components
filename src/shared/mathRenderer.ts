import { MATH_FONT } from "./mathConfig";
import type { DisplayIndent, NumberingContext } from "./mathjax/engine";

export type MathRenderResult = {
  html: string;
  /** Present only for the MathJax path - its stylesheet is adaptive
   * (grows as more math is typeset, see mathjax/engine.ts), so the caller
   * (Math.tsx) needs the current text to adopt onto its own shadow root
   * on every render. null for the KaTeX path, whose CSS is instead
   * adopted once, statically, by Math.element.ts - see that file's own
   * comment. */
  css: string | null;
  /** Serialized MathML for assistive technology and crawlers - MathJax
   * path only. KaTeX's own output already embeds a hidden `.katex-mathml`
   * alternative, so it reports null. */
  mathml: string | null;
  /** A TeX mistake MathJax rendered as an inline error node (it does not
   * throw); null when the expression is valid. KaTeX throws instead. */
  error?: string | null;
};

/**
 * Single-expression LaTeX -> HTML for whichever engine `build.config.yaml`
 * selects, used by Math.tsx for `<met-math>`'s literal `tex` prop.
 * RichCaption.tsx has its own dispatch for scanning mixed prose+math
 * caption text, which needs a different primitive per engine.
 *
 * Both branches are reached only via dynamic `import()` so only the
 * configured engine's code ships in a real build.
 */
export async function renderMathToHtml(
  tex: string,
  display: boolean,
  numbering?: NumberingContext,
  /** Display placement other than centred (MathJax; KaTeX uses CSS). */
  indent?: DisplayIndent,
): Promise<MathRenderResult> {
  if (!MATH_FONT) {
    const katex = (await import("katex")).default;
    // throwOnError:true - the caller catches this and shows its own
    // "LaTeX error: ..." UI. MathJax's default error handling (a visible
    // inline error node instead of throwing) is deliberately asymmetric.
    const html = katex.renderToString(tex, {
      displayMode: display,
      throwOnError: true,
    });
    return { html, css: null, mathml: null };
  }
  const { renderTexToHtml } = await import("./mathjax/engine");
  return renderTexToHtml(tex, display, numbering, indent);
}
