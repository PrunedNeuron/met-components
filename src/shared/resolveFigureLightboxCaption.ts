import type { CaptionStyle } from "./RichCaption";

export type FigureLightboxCaptionInput = {
  title?: string;
  caption?: string;
  captionStyle?: CaptionStyle;
  lightboxCaption?: string;
  hideLightboxCaption?: boolean;
  showLightboxCaption?: boolean;
};

/** Canonical visibility/fallback resolution shared by Figure authoring forms. */
export function resolveFigureLightboxCaption(
  input: FigureLightboxCaptionInput,
): { title: string; body: string; style: CaptionStyle } {
  const disabled =
    input.lightboxCaption === "false" ||
    input.hideLightboxCaption === true ||
    !(
      input.hideLightboxCaption === false || input.showLightboxCaption === true
    );
  return {
    title: disabled ? "" : (input.title ?? ""),
    body: disabled ? "" : (input.lightboxCaption ?? input.caption ?? ""),
    style: input.captionStyle ?? "default",
  };
}
