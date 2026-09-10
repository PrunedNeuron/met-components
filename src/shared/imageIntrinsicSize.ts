// A raster image always has a real, fixed pixel resolution - naturalWidth/
// naturalHeight report it accurately, independent of whatever CSS box it's
// displayed in. An SVG authored with only a `viewBox` (no `width`/`height`
// attributes on its root element) has no such thing - by the CSS/SVG
// integration spec, it has an intrinsic ASPECT RATIO but no intrinsic SIZE
// at all, so the browser falls back to a fixed "default object size":
// 300x150 CSS pixels, letterboxed to whatever aspect ratio the SVG does
// have. This is a real, deterministic, spec'd browser behavior, confirmed
// empirically (not assumed) via Playwright: a bare `viewBox="0 0 850 400"`
// SVG reports naturalWidth/Height of exactly 300/141 in this project's
// fit="fit" mode, completely independent of the figure's own `width` prop
// - the exact "SVG scaling unaffected by width" bug this file exists to
// detect and work around (see Figure.tsx).
const SVG_DEFAULT_OBJECT_WIDTH = 300;
const SVG_DEFAULT_OBJECT_HEIGHT = 150;

/**
 * True when (width, height) is EXACTLY what the 300x150 default-object-size
 * fallback produces for some aspect ratio - i.e. one dimension sits right
 * at the 300/150 ceiling and the other is at or under the matching ceiling
 * on the opposite axis (the letterboxed result). A real image would need
 * to coincidentally match this exact algorithm's output to produce a false
 * positive here - vanishingly unlikely for anything but a tiny icon, and
 * even then the fallback behavior this drives (fill the available width,
 * preserving aspect ratio - exactly what fit="natural" already does for
 * every image) is a reasonable, non-broken outcome for a real image that
 * size regardless.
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
