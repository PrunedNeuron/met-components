import { useMemo } from "react";
import type { CaptionStyle } from "./RichCaption";
import { buildCaptionHtml, sanitizeRichText } from "./RichCaption";

// Re-exported for existing callers (Figure.tsx, FigureGrid.tsx import it
// from here) - actually defined in RichCaption.tsx now, since
// RichCaption's own postProcess needs it directly and this file already
// imports FROM RichCaption.tsx; importing it back the other way would be
// a circular import between the two modules.
export { mightContainMath } from "./RichCaption";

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
