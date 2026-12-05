import { hasDelimitedMath } from "./mathDelimiters.mjs";

/**
 * Whether this text contains delimited LaTeX (see mathDelimiters.mjs for
 * the rules - prices such as "$5 and $10" are not math), used to decide
 * whether the lazily-loaded math engine (and the rich-text pipeline
 * around it) needs loading at all. Its own tiny module so a caller can
 * ask without importing the pipeline itself.
 */
export function mightContainMath(text: string): boolean {
  return hasDelimitedMath(text);
}
