import { useEffect, useState } from "react";

// Matches --dw-figure-transition-smooth's duration (420ms) - see
// Figure.css/FigureGrid.css. Kept as a plain constant rather than read
// from CSS because getting it from a custom property would require an
// extra render just to measure it; a duplicated literal here is a much
// smaller cost than that complexity, and the two are unlikely to drift
// silently since a close animation that runs noticeably longer/shorter
// than this constant is immediately obvious when testing. Exported so
// other overlays with a different state shape (FigureGrid's gallery,
// which needs an index alongside open/closed, not just a boolean) can
// still share this exact value instead of duplicating the literal.
export const CLOSE_ANIMATION_MS = 420;

/**
 * State machine for a dismissable overlay (lightbox, modal, etc.) that
 * needs a real exit animation, not just React unmounting the DOM node the
 * instant it's dismissed.
 *
 * Conditionally rendering `{isOpen && <Overlay/>}` alone can only ever
 * animate the ENTRANCE - the moment `isOpen` flips to false, React removes
 * the DOM node immediately, before any CSS transition or animation on it
 * has a chance to play. This hook adds a third "closing" state: the
 * overlay stays mounted (with a --closing class the CSS keys off, playing
 * the entrance animation in reverse) until the close animation's real
 * duration has elapsed, only then actually unmounting.
 *
 * Respects prefers-reduced-motion by skipping the whole "closing" wait
 * and unmounting immediately - reduced motion should mean no motion, not
 * just replacing motion with an equally-long silent pause.
 */
export function useDismissableOverlay() {
  const [state, setState] = useState<"closed" | "open" | "closing">("closed");

  const open = () => setState("open");

  const close = () => {
    const reduceMotion =
      typeof window.matchMedia === "function" &&
      window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    setState(reduceMotion ? "closed" : "closing");
  };

  useEffect(() => {
    if (state !== "closing") return;
    const timer = setTimeout(() => setState("closed"), CLOSE_ANIMATION_MS);
    return () => clearTimeout(timer);
  }, [state]);

  return {
    isOpen: state !== "closed",
    isClosing: state === "closing",
    open,
    close,
  };
}
