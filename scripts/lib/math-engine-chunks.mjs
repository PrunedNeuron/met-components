export const KATEX_MARKER = "KaTeX_Main-Regular";
export const MATHJAX_PAYLOAD_MARKER = /mjx-(?!container\b)/;

export const looksKatexRelated = (file) => /^(katex|auto-render)/.test(file);
export const looksMathJaxRelated = (file) =>
  /^(engine|chtml|FontData)/.test(file);

export function classifyMathEngineChunk(file, content) {
  const isKatex = content.includes(KATEX_MARKER) || looksKatexRelated(file);
  const isMathJax =
    MATHJAX_PAYLOAD_MARKER.test(content) || looksMathJaxRelated(file);

  if (isKatex && isMathJax) return "ambiguous";
  if (isKatex) return "katex";
  if (isMathJax) return "mathjax";
  return "unrelated";
}
