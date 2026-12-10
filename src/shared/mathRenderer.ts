import type { DisplayIndent, NumberingContext } from "./mathjax/engine";

export type MathRenderResult = {
  html: string;
  /** MathJax's stylesheet is adaptive (grows as more math is typeset,
   * see mathjax/engine.ts), so the caller (Math.tsx) adopts the current
   * text onto its own shadow root on every render. */
  css: string | null;
  /** Serialized MathML for assistive technology and crawlers. */
  mathml: string | null;
  /** A TeX mistake MathJax rendered as an inline error node (it does not
   * throw); null when the expression is valid. */
  error?: string | null;
};

/**
 * Single-expression LaTeX -> HTML (MathJax v4), used by Math.tsx for
 * `<met-math>`'s literal `tex` prop. The engine is reached only via a
 * dynamic `import()`, so pages without math never download it.
 */
export async function renderMathToHtml(
  tex: string,
  display: boolean,
  numbering?: NumberingContext,
  /** Display placement other than centred. */
  indent?: DisplayIndent,
): Promise<MathRenderResult> {
  const { renderTexToHtml } = await import("./mathjax/engine");
  return renderTexToHtml(tex, display, numbering, indent);
}
