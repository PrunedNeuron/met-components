/**
 * Small, focused helpers behind Carousel's adaptive nav-arrow contrast:
 * given the currently active slide's image, figure out whether the
 * small patch of that image directly behind each glass nav button is
 * bright or dark, so the arrow icon itself can switch between a near-
 * black and a white variant - staying legible over either a bright sky
 * or a dark shadow, without otherwise changing the glass button design
 * at all (see `useAdaptiveNavContrast.ts`'s own header comment for how
 * this gets wired into Carousel.tsx, and Carousel.css's own
 * `[data-tone="dark"]` rule for the one-line visual consequence).
 *
 * Deliberately simple: a single tiny (8x8) downsampled canvas read per
 * button, two possible tones, no continuous/per-frame analysis, no
 * blend-mode tricks, no histogram/percentile work.
 */

export type Rect = { x: number; y: number; width: number; height: number };

export type ArrowTone = "dark" | "light";

/**
 * Maps `targetRect` (given in the SAME coordinate space as
 * `containerWidth`/`containerHeight` - i.e. relative to the top-left of
 * the object-fit: cover image's own rendered box) into the image's
 * NATURAL (unscaled) pixel coordinates - the inverse of the scale+crop
 * `object-fit: cover` itself applies.
 *
 * `cover` scales the image (preserving its own aspect ratio) by
 * `max(containerWidth / naturalWidth, containerHeight / naturalHeight)`
 * - just enough that it fully covers the container in both dimensions -
 * then centers and crops whichever dimension overflows. Inverting that:
 * a point in container coordinates maps to natural image coordinates by
 * adding back the centered crop offset, then dividing by that same
 * scale factor.
 *
 * Returns `null` when the inputs are degenerate (zero/negative size) or
 * the mapped rect doesn't actually overlap the image at all (clamped to
 * zero area) - e.g. a button whose own box briefly extends outside the
 * image's rendered bounds during a layout transition.
 */
export function mapCoverRectToImageSpace(
  containerWidth: number,
  containerHeight: number,
  naturalWidth: number,
  naturalHeight: number,
  targetRect: Rect,
): Rect | null {
  if (
    containerWidth <= 0 ||
    containerHeight <= 0 ||
    naturalWidth <= 0 ||
    naturalHeight <= 0
  ) {
    return null;
  }
  const scale = Math.max(
    containerWidth / naturalWidth,
    containerHeight / naturalHeight,
  );
  const offsetX = (naturalWidth * scale - containerWidth) / 2;
  const offsetY = (naturalHeight * scale - containerHeight) / 2;

  const x = (targetRect.x + offsetX) / scale;
  const y = (targetRect.y + offsetY) / scale;
  const width = targetRect.width / scale;
  const height = targetRect.height / scale;

  const clampedX = Math.max(0, Math.min(x, naturalWidth));
  const clampedY = Math.max(0, Math.min(y, naturalHeight));
  const clampedWidth = Math.max(0, Math.min(width, naturalWidth - clampedX));
  const clampedHeight = Math.max(0, Math.min(height, naturalHeight - clampedY));
  if (clampedWidth <= 0 || clampedHeight <= 0) return null;
  return {
    x: clampedX,
    y: clampedY,
    width: clampedWidth,
    height: clampedHeight,
  };
}

/** Rec. 709 relative luminance, normalized to 0 (black) - 1 (white). */
export function computeAverageLuminance(data: {
  length: number;
  [index: number]: number;
}): number {
  const pixelCount = data.length / 4;
  if (pixelCount <= 0) return 0;
  let sum = 0;
  for (let i = 0; i < data.length; i += 4) {
    const r = data[i] ?? 0;
    const g = data[i + 1] ?? 0;
    const b = data[i + 2] ?? 0;
    sum += 0.2126 * r + 0.7152 * g + 0.0722 * b;
  }
  return sum / pixelCount / 255;
}

// A single threshold splitting "bright enough that a dark arrow reads
// better" from "dark enough that the existing white arrow already
// works" - deliberately just one number, not a curve/percentile.
const LUMINANCE_THRESHOLD = 0.55;

export function toneForLuminance(luminance: number): ArrowTone {
  return luminance >= LUMINANCE_THRESHOLD ? "dark" : "light";
}

// Small enough that reading it back is cheap regardless of the source
// image's real resolution - this only ever needs an AVERAGE, not detail.
const SAMPLE_SIZE = 8;

/**
 * Draws the `sampleRect` (natural image pixel coordinates - see
 * `mapCoverRectToImageSpace`) region of `img` onto a tiny offscreen
 * canvas and returns its average luminance, or `null` if that can't be
 * done safely.
 *
 * `null` covers two real, expected cases, both handled identically
 * (fail safe, no thrown error): a cross-origin image with no CORS
 * headers taints the canvas, so `getImageData()` throws a
 * `SecurityError` - caught here, not avoided by touching the image's
 * own `crossOrigin` (this project never requests images with CORS mode,
 * and doing so here just to sample a few pixels would mean re-fetching
 * them under a different mode); and an environment with no real 2D
 * canvas context (this project's own Vitest/jsdom unit tests) where
 * `getContext("2d")` itself returns `null`.
 */
export function sampleImageLuminance(
  img: HTMLImageElement,
  sampleRect: Rect,
): number | null {
  try {
    const canvas = document.createElement("canvas");
    canvas.width = SAMPLE_SIZE;
    canvas.height = SAMPLE_SIZE;
    const ctx = canvas.getContext("2d", { willReadFrequently: true });
    if (!ctx) return null;
    ctx.drawImage(
      img,
      sampleRect.x,
      sampleRect.y,
      sampleRect.width,
      sampleRect.height,
      0,
      0,
      SAMPLE_SIZE,
      SAMPLE_SIZE,
    );
    const { data } = ctx.getImageData(0, 0, SAMPLE_SIZE, SAMPLE_SIZE);
    return computeAverageLuminance(data);
  } catch {
    return null;
  }
}

/**
 * The one function `useAdaptiveNavContrast.ts` actually calls per
 * button - composes the three steps above (map -> sample -> classify)
 * and returns `null` (meaning: leave the default tone alone) whenever
 * any step can't produce a real answer.
 */
export function computeArrowTone(
  img: HTMLImageElement,
  imageContainerRect: Rect,
  buttonRectRelativeToImage: Rect,
): ArrowTone | null {
  const sampleRect = mapCoverRectToImageSpace(
    imageContainerRect.width,
    imageContainerRect.height,
    img.naturalWidth,
    img.naturalHeight,
    buttonRectRelativeToImage,
  );
  if (!sampleRect) return null;
  const luminance = sampleImageLuminance(img, sampleRect);
  if (luminance === null) return null;
  return toneForLuminance(luminance);
}
