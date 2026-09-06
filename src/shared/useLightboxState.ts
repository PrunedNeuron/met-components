import { useCallback, useEffect, useState } from "react";

// Matches --met-figure-transition-smooth's duration (420ms) - see
// Figure.css/FigureGrid.css. Kept as a plain constant rather than read
// from CSS because getting it from a custom property would require an
// extra render just to measure it; a duplicated literal here is a much
// smaller cost than that complexity, and the two are unlikely to drift
// silently since a close animation that runs noticeably longer/shorter
// than this constant is immediately obvious when testing.
export const CLOSE_ANIMATION_MS = 420;

/**
 * State machine for a dismissable, navigable lightbox (one image for
 * Figure, N images for FigureGrid's gallery) that needs a real exit
 * animation, not just React unmounting the DOM node the instant it's
 * dismissed - and, for N>1, prev/next navigation between the closing
 * animation transitions correctly too.
 *
 * This generalizes what were previously TWO separate, independently
 * written implementations of the exact same idea: Figure used
 * useDismissableOverlay (a plain boolean open/closed/closing machine,
 * now removed - this hook is a strict superset of it), while FigureGrid
 * reimplemented the same "don't unmount until the close animation
 * finishes" logic inline via its own galleryIndex/galleryClosing state,
 * specifically because it ALSO needed to remember WHICH image was
 * showing throughout - a shape useDismissableOverlay's plain boolean
 * didn't fit. Representing "open" as "index is not null" (rather than a
 * separate boolean alongside a separate index) is what makes one hook
 * correctly serve both shapes: Figure always opens index 0 (there's
 * only ever one image); FigureGrid opens whichever index was clicked
 * and navigates freely between them while open.
 *
 * Respects prefers-reduced-motion by skipping the whole "closing" wait
 * and unmounting immediately - reduced motion should mean no motion,
 * not just replacing motion with an equally-long silent pause.
 */
export function useLightboxState() {
  const [index, setIndex] = useState<number | null>(null);
  const [isClosing, setIsClosing] = useState(false);

  const isOpen = index !== null;

  const open = useCallback((i: number) => {
    setIndex(i);
  }, []);

  const close = useCallback(() => {
    const reduceMotion =
      typeof window.matchMedia === "function" &&
      window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (reduceMotion) {
      setIndex(null);
      return;
    }
    setIsClosing(true);
  }, []);

  useEffect(() => {
    if (!isClosing) return;
    const timer = setTimeout(() => {
      setIsClosing(false);
      setIndex(null);
    }, CLOSE_ANIMATION_MS);
    return () => clearTimeout(timer);
  }, [isClosing]);

  // Wraps in both directions, matching FigureGrid's pre-existing goTo
  // behavior exactly (e.g. index -1 on a 5-image gallery goes to 4, not
  // to a clamped 0) - a deliberate design choice for a gallery, not an
  // oversight: reaching either end and continuing to navigate should
  // cycle back around, not dead-end.
  const goTo = useCallback((i: number, count: number) => {
    if (count === 0) return;
    setIndex(((i % count) + count) % count);
  }, []);

  return { index, isOpen, isClosing, open, close, goTo };
}
