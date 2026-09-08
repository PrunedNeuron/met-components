import { useEffect, useState } from "react";

// Matches --met-duration-fast (260ms, see build.config.yaml) - the same
// token this hint's own hover/interaction motion would use if it had any;
// picked here too so the fade-out reads as part of the same coordinated
// motion language as everything else, not a one-off timing.
const FADE_OUT_MS = 260;
// Long enough to actually register as a hint (not a flash), short enough
// to stop being an obstruction over the image once the point's been made -
// real feedback: a hint that persists for several seconds reads as
// nagging for anyone who never intends to zoom at all, sitting over the
// image for far longer than it takes to notice and read seven words.
// Lowered from 3500ms after the same feedback ("lasts too long, rather
// disruptive") - this is roughly how long a glanced-at UI toast needs to
// register, not how long it takes to fully read and act on it.
const AUTO_HIDE_MS = 1800;

/**
 * A brief, subtle animated hint (a small mouse glyph with its scroll wheel
 * gently sliding down and fading, looping) suggesting "scroll to zoom" -
 * shown only while zoomPan is enabled and the image hasn't been zoomed yet
 * (isZoomed false - the caller, shared/Lightbox.tsx, stops rendering this
 * component entirely the moment the user actually zooms). Independently of
 * that, this component ALSO hides itself after a few seconds even if the
 * user never zooms at all - discoverable once, not a permanent fixture
 * sitting over part of the image for the whole time it's open. Re-mounts
 * fresh (and so re-arms this timer) every time the lightbox reopens, since
 * shared/Lightbox.tsx only ever renders this conditionally from inside its
 * own render - a real unmount, not a hidden/shown toggle - each time
 * zoomPan is true and isZoomed is false again.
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
  // "visible" -> "leaving" (CSS opacity transition plays) -> "gone"
  // (unmounted) - the same shape as useLightboxState's isOpen/isClosing
  // split, for the same reason: unmounting the instant the timer fires
  // would just make the hint vanish with a jump, no different from the
  // abrupt disappearance a permanently-shown hint already has today.
  const [phase, setPhase] = useState<"visible" | "leaving" | "gone">("visible");

  useEffect(() => {
    const hideTimer = setTimeout(() => {
      // Reduced motion means no motion, not an equally-long silent
      // pause before the same disappearance - matches useLightboxState's
      // own close() doing exactly this same check for exactly this same
      // reason.
      const reduceMotion =
        typeof window.matchMedia === "function" &&
        window.matchMedia("(prefers-reduced-motion: reduce)").matches;
      setPhase(reduceMotion ? "gone" : "leaving");
    }, AUTO_HIDE_MS);
    return () => clearTimeout(hideTimer);
  }, []);

  useEffect(() => {
    if (phase !== "leaving") return;
    const removeTimer = setTimeout(() => setPhase("gone"), FADE_OUT_MS);
    return () => clearTimeout(removeTimer);
  }, [phase]);

  if (phase === "gone") return null;

  return (
    <div
      className={`met-lightbox-scroll-hint${phase === "leaving" ? " met-lightbox-scroll-hint--leaving" : ""}`}
      aria-hidden="true"
    >
      <span className="met-lightbox-scroll-hint-mouse">
        <span className="met-lightbox-scroll-hint-wheel" />
      </span>
      <span className="met-lightbox-scroll-hint-label">Scroll to zoom</span>
    </div>
  );
}
