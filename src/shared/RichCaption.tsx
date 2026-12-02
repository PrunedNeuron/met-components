import { RichText } from "./RichText";

export type { CaptionStyle } from "./captionHtml";
export { buildCaptionHtml } from "./captionHtml";

/**
 * A caption/title surface: sanitized title+caption HTML (see
 * `buildCaptionHtml`) rendered through the shared `RichText` pipeline.
 * Caption-specific composition and styling live with each caption's own
 * stylesheet; everything that is rich text lives in `RichText.tsx`.
 */
export const RichCaption = RichText;
