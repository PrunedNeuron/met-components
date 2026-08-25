import { useMemo } from "react";
import type { CaptionStyle } from "./RichCaption";
import { buildCaptionHtml, sanitizeRichText } from "./RichCaption";

/**
 * Combines title+caption into one sanitized HTML string, memoized on the
 * inputs that actually determine it. Every caption in this project (a
 * Figure's own, FigureGrid's shared caption, and each per-image caption)
 * goes through this exact same three-step pipeline - this used to be a
 * separately-written, identical useMemo call in each of those three
 * places.
 */
export function useCaptionHtml(
  title: string | undefined,
  caption: string | undefined,
  style: CaptionStyle,
): string {
  return useMemo(
    () => sanitizeRichText(buildCaptionHtml(title, caption, style)),
    [title, caption, style],
  );
}

/**
 * Cheap heuristic for "does this text contain LaTeX delimiters" - used to
 * decide whether the (nontrivial) KaTeX stylesheet needs injecting at
 * all. Previously an inline regex literal repeated at each caption call
 * site; centralized so the delimiter set (must match RichCaption's
 * postProcess) only needs updating in one place if it ever changes.
 */
export function mightContainMath(text: string): boolean {
  return /\$|\\\(|\\\[/.test(text);
}
