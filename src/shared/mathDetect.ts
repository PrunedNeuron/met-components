/**
 * Cheap heuristic for "does this text contain LaTeX delimiters", used to
 * decide whether the lazily-loaded math engine (and the rich-text
 * pipeline around it) needs loading at all. Its own tiny module so a
 * caller can ask without importing the pipeline itself.
 */
export function mightContainMath(text: string): boolean {
  return /\$|\\\(|\\\[/.test(text);
}
