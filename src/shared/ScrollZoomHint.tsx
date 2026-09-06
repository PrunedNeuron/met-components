import { Mouse } from "./icons";

/**
 * A brief, subtle animated hint (the mouse icon's scroll-wheel indicator
 * gently pulses/shifts) suggesting "scroll to zoom" - shown only while
 * zoomPan is enabled and the image hasn't been zoomed yet (isZoomed
 * false), so it naturally disappears the moment the user actually
 * discovers the gesture, whether via wheel or a click-to-zoom tap, rather
 * than staying visible and redundant forever.
 */
export function ScrollZoomHint() {
  return (
    <div className="met-lightbox-scroll-hint" aria-hidden="true">
      <Mouse size={26} strokeWidth={1.75} />
      <span className="met-lightbox-scroll-hint-label">Scroll to zoom</span>
    </div>
  );
}
