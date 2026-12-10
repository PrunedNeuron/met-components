/**
 * The one place image dimensions are parsed and derived - mirrored exactly
 * by dokuwiki-plugin/metcomponents/inc/image/dimensions.php (parity:
 * tests/fixtures/image-dimensions.json).
 *
 * - intrinsic: the file's own pixels. Authoritative: aspect ratio,
 *   `fit="original"` and the derivative ladder come from it, and it is
 *   never replaced by a rounded display size.
 * - display: the `<img>`'s HTML `width`/`height` - the authored `width`
 *   at the intrinsic ratio, otherwise the intrinsic size.
 * - derivative: `srcset` `w` descriptors only.
 * - layout: CSS caps (`max-inline-size`, `--met-figure-max-width`).
 */
export type Dimensions = { width: number; height: number };

const HTML_SPACE_EDGES = /^[\t\n\f\r ]+|[\t\n\f\r ]+$/g;
const POSITIVE_LENGTH = /^[1-9][0-9]{0,4}$/;

/** A positive whole CSS-pixel length as authored (`"800"`), else undefined. */
export const parseLength = (
  value: string | number | null | undefined,
): number | undefined => {
  if (value === null || value === undefined) return undefined;
  const text = String(value).replace(HTML_SPACE_EDGES, "");
  return POSITIVE_LENGTH.test(text) ? Number(text) : undefined;
};

const isPositive = (n: number | undefined): n is number =>
  n !== undefined && Number.isFinite(n) && n > 0;

/**
 * The file's own size: both authored values when valid, else `measured`,
 * else undefined - never half a pair.
 */
export const intrinsicDimensions = (
  width: string | number | null | undefined,
  height: string | number | null | undefined,
  measured?: Partial<Dimensions> | null,
): Dimensions | undefined => {
  const w = parseLength(width);
  const h = parseLength(height);
  if (w !== undefined && h !== undefined) return { width: w, height: h };
  if (measured && isPositive(measured.width) && isPositive(measured.height))
    return { width: measured.width, height: measured.height };
  return undefined;
};

/**
 * The `<img>`'s HTML `width`/`height`: the display width with the height
 * keeping the intrinsic ratio (rounded half up, at least 1), or the
 * intrinsic size when no display width was authored.
 */
export const displayDimensions = (
  intrinsic: Dimensions | undefined,
  displayWidth: number | undefined,
): Dimensions | undefined => {
  if (!intrinsic) return undefined;
  if (displayWidth === undefined) return intrinsic;
  return {
    width: displayWidth,
    height: Math.max(
      1,
      Math.floor((displayWidth * intrinsic.height) / intrinsic.width + 0.5),
    ),
  };
};
