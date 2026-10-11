import { RichText, type RichTextProps } from "./RichText";

export type CaptionStyle =
  | "default"
  | "minimal"
  | "badge"
  | "quote"
  | "eyebrow"
  | "underline"
  | "serif"
  | "boxed";

/**
 * Combines title + caption into ONE html string using the established
 * inline "<strong>Title</strong>: caption text" pattern - both may
 * contain rich HTML (links, icons, formatting), not just plain text.
 *
 * The "badge" and "eyebrow" caption styles render the title visually
 * separated from the caption already (a filled pill, or its own line
 * above via display:block) - a literal ": " after it would read as
 * redundant punctuation, so those two use a plain space instead.
 */
export function buildCaptionHtml(
  title?: string,
  caption?: string,
  style: CaptionStyle = "default",
): string {
  if (!title && !caption) return "";
  const separator = style === "badge" || style === "eyebrow" ? " " : ": ";
  if (title && caption)
    return `<strong>${title}</strong>${separator}${caption}`;
  return title ? `<strong>${title}</strong>` : (caption ?? "");
}

/**
 * A caption/title surface: sanitized title+caption HTML (see
 * `buildCaptionHtml`) rendered through the shared `RichText` pipeline.
 * Caption-specific composition and styling live with each caption's own
 * stylesheet; everything that is rich text lives in `RichText.tsx`.
 */
export const RichCaption = RichText;
export type RichCaptionProps = RichTextProps;
