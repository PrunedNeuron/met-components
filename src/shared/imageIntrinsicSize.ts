// An SVG authored with only a `viewBox` (no width/height attributes on its
// root) has an intrinsic aspect ratio but no intrinsic size, per the
// CSS/SVG spec - the browser falls back to a fixed 300x150 CSS pixel
// "default object size", letterboxed to the SVG's aspect ratio, which
// naturalWidth/Height then report regardless of the figure's own width
// prop. This file detects that fallback so Figure.tsx can route around it.
const SVG_DEFAULT_OBJECT_WIDTH = 300;
const SVG_DEFAULT_OBJECT_HEIGHT = 150;

/**
 * True when (width, height) is exactly what the 300x150 default-object-size
 * fallback produces for some aspect ratio. A real image coincidentally
 * matching this is vanishingly unlikely outside a tiny icon, and even then
 * the fallback behavior this triggers (fill available width, preserve
 * aspect ratio) is a reasonable outcome regardless.
 */
export function looksLikeSvgDefaultObjectSize(
  width: number,
  height: number,
): boolean {
  if (!width || !height) return false;
  return (
    (width === SVG_DEFAULT_OBJECT_WIDTH &&
      height <= SVG_DEFAULT_OBJECT_HEIGHT) ||
    (height === SVG_DEFAULT_OBJECT_HEIGHT && width <= SVG_DEFAULT_OBJECT_WIDTH)
  );
}
