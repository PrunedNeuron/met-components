import generatedConfig from "./generated-config.json";

/**
 * The build-time lightbox.caption.* tunables from build.config.yaml,
 * threaded through scripts/generate-design-tokens.mjs's
 * generated-config.json (never fetched or computed at runtime - see that
 * file's own header comment) - the same pattern shared/mathConfig.ts
 * already uses for math.font.
 *
 * Every export here has an in-code DEFAULT (matching this project's own
 * previously-hardcoded values in shared/useLightboxCaptionHeight.ts,
 * confirmed against real captions via Playwright before this file
 * existed) applied via `??`, so a build.config.yaml that's missing the
 * whole `lightbox` section - or just one key in it - degrades gracefully
 * to the same behavior as before this file existed, rather than the build
 * breaking or the runtime computing with `undefined`. Read once, at
 * module scope, rather than per call site - this can never change without
 * a full rebuild.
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

// Extra room reserved, on top of a caption's own real content height, for
// the "Show more"/"Show less" toggle itself, in text lines.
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
