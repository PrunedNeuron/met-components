/**
 * A brief, subtle animated hint (a small mouse glyph with its scroll wheel
 * gently sliding down and fading, looping) suggesting "scroll to zoom" -
 * shown only while zoomPan is enabled and the image hasn't been zoomed yet
 * (isZoomed false), so it naturally disappears the moment the user
 * actually discovers the gesture, whether via wheel or a click-to-zoom
 * tap, rather than staying visible and redundant forever.
 *
 * The mouse glyph is hand-built from two plain HTML elements (a
 * border-radius'd box for the body, a small pill for the wheel), not an
 * icon library's SVG - deliberately, so the "wheel" animates as a single,
 * fully own pixel-controlled element (exact size/position/timing, no
 * dependence on how a third-party icon's internal `<path>` happens to be
 * drawn or how CSS transforms resolve against an SVG child's coordinate
 * system, which varies subtly by spec/browser version for anything more
 * than the icon's own outer box).
 */
export function ScrollZoomHint() {
  return (
    <div className="met-lightbox-scroll-hint" aria-hidden="true">
      <span className="met-lightbox-scroll-hint-mouse">
        <span className="met-lightbox-scroll-hint-wheel" />
      </span>
      <span className="met-lightbox-scroll-hint-label">Scroll to zoom</span>
    </div>
  );
}
