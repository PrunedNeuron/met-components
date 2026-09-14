/**
 * The lightbox-caption fallback chain shared by Figure (its own single
 * image) and FigureGrid (whichever gallery image is currently open) -
 * used to be written out inline, slightly differently, in each file; the
 * two versions had drifted (FigureGrid's own copy never implemented the
 * "hidden by default unless explicitly opted in" half at all, showing the
 * lightbox caption by default while Figure hid it by default - the same
 * prop meant two different things depending on which component rendered
 * it). One function now, used by both, so that can't happen again.
 */
export type LightboxCaptionSource = {
  title?: string;
  caption?: string;
  lightboxCaption?: string;
  hideLightboxCaption?: boolean;
  showLightboxCaption?: boolean;
};

export type ResolvedLightboxCaption = {
  title: string;
  body: string;
  disabled: boolean;
};

/**
 * `lightboxCaption="false"` or `hideLightboxCaption=true` always hides
 * it; otherwise it's shown only once explicitly opted back in, via
 * `showLightboxCaption` or an explicit `hideLightboxCaption={false}` -
 * hidden by default, since most lightbox usage repeats an already-long
 * on-page caption over the zoomed image less often than not.
 */
export function resolveLightboxCaptionSource(
  source: LightboxCaptionSource,
): ResolvedLightboxCaption {
  const disabled =
    source.lightboxCaption === "false" ||
    source.hideLightboxCaption === true ||
    !(
      source.hideLightboxCaption === false ||
      source.showLightboxCaption === true
    );

  return {
    disabled,
    title: disabled ? "" : (source.title ?? ""),
    body: disabled ? "" : (source.lightboxCaption ?? source.caption ?? ""),
  };
}
