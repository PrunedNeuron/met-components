import { useCallback, useEffect, useRef, useState } from "react";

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
 *
 * The three optional callbacks are this hook's one integration point for
 * `shared/hostEvents.ts`'s `met-figure-open`/`-close`/`-navigate` custom
 * events (Figure/FigureGrid pass a `dispatchHostEvent(...)` closure for
 * each) - notification of open/close/navigate belongs here, in the one
 * place that already owns exactly when each of those genuinely happens
 * (in particular, `onClose` fires once the close ANIMATION finishes, not
 * on the initial call to `close()` - matching what a listener actually
 * wants to know), rather than each component re-deriving that timing
 * itself. A no-op (identical behavior to before these existed) when
 * omitted, e.g. in a future non-custom-element use of these components.
 */
export function useLightboxState(
  onOpen?: (index: number) => void,
  onClose?: (index: number) => void,
  onNavigate?: (index: number) => void,
) {
  const [index, setIndex] = useState<number | null>(null);
  const [isClosing, setIsClosing] = useState(false);
  // The most recently opened/navigated-to index, kept around specifically
  // for onClose - by the time a close animation finishes, `index` itself
  // has already reset to null, but "which image was open" is exactly the
  // detail worth putting in the close event.
  const lastIndexRef = useRef(0);

  const isOpen = index !== null;

  // Callers pass fresh closures every render. Read through a ref so open/
  // close/goTo keep one identity and - more importantly - a parent render
  // during the close animation does not clear and restart its timer.
  const callbacksRef = useRef({ onOpen, onClose, onNavigate });
  callbacksRef.current = { onOpen, onClose, onNavigate };

  const open = useCallback((i: number) => {
    lastIndexRef.current = i;
    setIndex(i);
    callbacksRef.current.onOpen?.(i);
  }, []);

  const close = useCallback(() => {
    const reduceMotion =
      typeof window.matchMedia === "function" &&
      window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (reduceMotion) {
      setIndex(null);
      callbacksRef.current.onClose?.(lastIndexRef.current);
      return;
    }
    setIsClosing(true);
  }, []);

  useEffect(() => {
    if (!isClosing) return;
    const timer = setTimeout(() => {
      setIsClosing(false);
      setIndex(null);
      callbacksRef.current.onClose?.(lastIndexRef.current);
    }, CLOSE_ANIMATION_MS);
    return () => clearTimeout(timer);
  }, [isClosing]);

  // Wraps in both directions (index -1 on a 5-image gallery goes to 4) -
  // reaching either end cycles back around rather than dead-ending.
  const goTo = useCallback((i: number, count: number) => {
    if (count === 0) return;
    const next = ((i % count) + count) % count;
    lastIndexRef.current = next;
    setIndex(next);
    callbacksRef.current.onNavigate?.(next);
  }, []);

  return { index, isOpen, isClosing, open, close, goTo };
}
