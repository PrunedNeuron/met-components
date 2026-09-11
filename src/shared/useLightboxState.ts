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
 * State machine for a dismissable, navigable lightbox: needs a real exit
 * animation (not an instant unmount) and, for a gallery, prev/next
 * navigation between images. Shared by Figure (always opens index 0,
 * there's only one image) and FigureGrid (opens whichever index was
 * clicked, navigates freely while open) - representing "open" as "index
 * is not null" rather than a separate boolean is what lets one hook serve
 * both shapes.
 *
 * Respects prefers-reduced-motion by skipping the closing wait and
 * unmounting immediately.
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

  // Wraps in both directions (index -1 on a 5-image gallery goes to 4) -
  // reaching either end cycles back around rather than dead-ending.
  const goTo = useCallback((i: number, count: number) => {
    if (count === 0) return;
    setIndex(((i % count) + count) % count);
  }, []);

  return { index, isOpen, isClosing, open, close, goTo };
}
