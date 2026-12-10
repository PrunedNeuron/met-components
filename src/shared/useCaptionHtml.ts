import { useMemo } from "react";
import type { CaptionStyle } from "./RichCaption";
import { buildCaptionHtml } from "./RichCaption";
import { sanitizeRichText } from "./RichText";

// Re-exported for existing callers (Figure.tsx, FigureGrid.tsx import it
// from here) - defined in the shared RichText module.
export { mightContainMath } from "./RichText";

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
  options: { mirror?: boolean } = {},
): string {
  const mirror = Boolean(options.mirror);
  return useMemo(
    () => sanitizeRichText(buildCaptionHtml(title, caption, style), { mirror }),
    [title, caption, style, mirror],
  );
}
