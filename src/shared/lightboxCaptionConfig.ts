import generatedConfig from "./generated-config.json";

/**
 * The build-time lightbox.caption.* tunables from build.config.yaml,
 * baked into generated-config.json - same pattern as mathConfig.ts. Each
 * export has an in-code default via `??`, so a build.config.yaml missing
 * the `lightbox` section (or a key in it) degrades gracefully rather than
 * breaking the build.
 */

const config = generatedConfig as {
  lightboxCaptionMaxShareOfAvailable?: number;
  lightboxCaptionToggleAllowanceLines?: number;
  lightboxCaptionMinViableLines?: number;
  lightboxCaptionSafetyMarginPx?: number;
};

// The caption's ceiling, as a fraction of the dialog's total available
// height, ONLY once there genuinely isn't room for both the image and the
// caption at their own natural size - see
// shared/useLightboxCaptionHeight.ts's own header comment for the full
// algorithm this feeds into.
export const CAPTION_MAX_SHARE_OF_AVAILABLE: number =
  config.lightboxCaptionMaxShareOfAvailable ?? 0.2;

// Extra breathing room reserved, on top of a caption's own real content
// height, below the last line of text, in text lines.
export const TOGGLE_ALLOWANCE_LINES: number =
  config.lightboxCaptionToggleAllowanceLines ?? 1.3;

// The smallest amount of caption space worth keeping at all under extreme
// constraints, in text lines, before hiding the caption entirely instead.
export const MIN_VIABLE_CAPTION_LINES: number =
  config.lightboxCaptionMinViableLines ?? 2.6;

// A small safety margin (px) subtracted from the measured available space
// to absorb sub-pixel rounding between several independent
// getComputedStyle reads.
export const SAFETY_MARGIN_PX: number =
  config.lightboxCaptionSafetyMarginPx ?? 4;
