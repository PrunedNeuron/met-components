import { useLayoutEffect, useRef } from "react";
import { type AnimationStyle, runEntranceAnimation } from "./entranceAnimation";

export {
  ANIMATION_STYLES,
  type AnimationStyle,
  runEntranceAnimation,
} from "./entranceAnimation";

/**
 * Reveals an element with a real spring-physics animation (via Motion) the
 * first time it scrolls into view - opt-in, and off by default (`"none"`
 * does nothing, no observer is even created). Uses the browser's native
 * IntersectionObserver for the "has it scrolled into view" detection
 * rather than pulling in a library helper for that part - the platform
 * already does this for free, so there's no reason to ship bytes for it.
 *
 * `delaySeconds` supports staggering a list of elements (see FigureGrid) -
 * for a physically-reordered list (`<met-card-grid>`'s sort engine), this
 * can keep changing for an element long after it mounts. Two things must
 * both hold at once, which is why this hook is written the way it is
 * below rather than simply depending on `delaySeconds`:
 *
 * 1. "Play once on first reveal" (this hook's whole contract) means once
 *    an element has ACTUALLY revealed, nothing later may hide/replay it -
 *    a card that already faded in must not flicker back to hidden merely
 *    because a resort changed its stagger delay.
 * 2. A card that hasn't revealed yet (still scrolled out of view) SHOULD
 *    still use its most current stagger delay once it finally does reveal
 *    - freezing it at whatever delay was current at mount would make a
 *    resort before the first reveal produce a stale, wrong stagger.
 */
export function useEntranceAnimation<T extends HTMLElement>(
  style: AnimationStyle,
  delaySeconds = 0,
  /** Animates this element instead of the returned ref's (Card animates its own shadow host, outside its render tree). */
  target?: T | null,
  /** Distinguishes several animated parts of one component (a gallery's items), each played once - see `revealed`. */
  identity?: string,
) {
  const ref = useRef<T>(null);
  const hasRevealedRef = useRef(false);
  // Updated on every render (never inside an effect, never as an effect
  // dependency) so observeOnce's callback below - which may fire long
  // after mount - always reads whatever delay is current AT THE MOMENT
  // the element actually reveals, not a value captured once at mount.
  const delayRef = useRef(delaySeconds);
  delayRef.current = delaySeconds;

  // A layout effect: the hidden pre-reveal state must be in place before
  // the commit that renders the element is painted, or it shows, hides,
  // then fades in.
  useLayoutEffect(() => {
    const el = target ?? ref.current;
    // Once genuinely revealed, this effect is permanently a no-op for
    // this element - see this hook's own header comment, point 1. A
    // later re-run (style changing, in the unlikely event it does) must
    // never re-hide/re-observe an already-revealed element.
    if (!el || style === "none" || hasRevealedRef.current) return;
    return runEntranceAnimation(
      el,
      style,
      () => delayRef.current,
      () => {
        hasRevealedRef.current = true;
      },
      identity,
    );
  }, [style, target, identity]);

  return ref;
}
