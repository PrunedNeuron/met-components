import { animate } from "motion/mini";
import { useLayoutEffect, useRef } from "react";
import { observeOnce } from "./intersectionObserverPool";
import { prefersReducedMotion } from "./prefersReducedMotion";

export type AnimationStyle =
  | "none"
  | "fade"
  | "fade-up"
  | "fade-scale"
  | "zoom-in";

const PRESETS: Record<
  Exclude<AnimationStyle, "none">,
  { initial: Keyframe; final: Keyframe }
> = {
  fade: { initial: { opacity: 0 }, final: { opacity: 1 } },
  "fade-up": {
    initial: { opacity: 0, transform: "translateY(18px)" },
    final: { opacity: 1, transform: "translateY(0)" },
  },
  "fade-scale": {
    initial: { opacity: 0, transform: "scale(0.96)" },
    final: { opacity: 1, transform: "scale(1)" },
  },
  "zoom-in": {
    initial: { opacity: 0, transform: "scale(0.9)" },
    final: { opacity: 1, transform: "scale(1)" },
  },
};

/**
 * The full valid `AnimationStyle` value set, derived from `PRESETS` itself
 * (never hand-duplicated) - for a caller that receives an unvalidated
 * enum-shaped attribute value (HTML attributes are never runtime-checked
 * against a contract's own `values` list - see propCoercion.ts) and needs
 * to fall back safely before this hook ever sees it, the way Card.tsx
 * already does for `variant`. `style === "none"` already short-circuits
 * safely inside this hook without ever touching `PRESETS`, so a malformed
 * value must be caught BEFORE it reaches here - `PRESETS[style]` for an
 * unrecognized key is `undefined`, and this hook's own `preset.initial`/
 * `preset.final` access would throw.
 */
export const ANIMATION_STYLES: readonly AnimationStyle[] = [
  "none",
  ...(Object.keys(PRESETS) as Exclude<AnimationStyle, "none">[]),
];

/**
 * Entrances that have played (or were skipped because they were already on
 * screen): per custom element, the identities of its animated parts - one
 * (`""`) for a Figure, Card or table, one per item for a gallery whose
 * items share its shadow host. Keyed by the custom element rather than the
 * animated node, so a component that is removed and later reinserted (a
 * fresh React root, new nodes) never replays them, while a gallery item
 * added later still plays its own.
 */
const revealed = new WeakMap<Element, Set<string>>();
function markRevealed(key: Element, identity: string): void {
  const done = revealed.get(key);
  if (done) done.add(identity);
  else revealed.set(key, new Set([identity]));
}

/** The custom element an entrance belongs to: `el` itself when it is one (a Card or table host), else the shadow host `el` renders in. */
function owner(el: HTMLElement): Element {
  if (el.localName.includes("-")) return el;
  const root = el.getRootNode();
  return root instanceof ShadowRoot ? root.host : el;
}

/**
 * Whether `el` is on screen while its component already showed content
 * there before upgrading (server-rendered children such as a figure's
 * fallback image, card sections or a table) - hiding it now would make
 * visible content flash out and back in. The server-rendered text block
 * (`[data-met-fallback-text]`, see fallbackText() in component.php) is
 * never shown while JavaScript runs, so it does not count.
 */
function alreadyShowing(el: HTMLElement): boolean {
  const host = owner(el);
  const showsContent = Array.from(host.children).some(
    (child) => !child.hasAttribute("data-met-fallback-text"),
  );
  if (!showsContent) return false;
  const r = el.getBoundingClientRect();
  return (
    r.width > 0 &&
    r.height > 0 &&
    r.bottom > 0 &&
    r.right > 0 &&
    r.top < window.innerHeight &&
    r.left < window.innerWidth
  );
}

/**
 * The framework-free core of `useEntranceAnimation`, also used directly by
 * light-DOM custom elements that have no React tree (`<met-table>`).
 * Hides `el` (unless the user prefers reduced motion), reveals it once on
 * first scroll into view, and returns a cleanup that stops observing.
 * `onReveal` fires when the element becomes (or is immediately made)
 * visible; `getDelay` is read at reveal time (see the hook's header
 * comment, point 2).
 *
 * Never hides content the reader can already see (see `alreadyShowing`),
 * plays at most once per component and `identity` (see `revealed`), and
 * leaves the element visible whenever the observer or the animation is
 * unavailable or fails.
 */
export function runEntranceAnimation(
  el: HTMLElement,
  style: Exclude<AnimationStyle, "none">,
  getDelay: () => number,
  onReveal: () => void,
  identity = "",
): (() => void) | undefined {
  const preset = PRESETS[style];
  const key = owner(el);

  if (
    revealed.get(key)?.has(identity) ||
    prefersReducedMotion() ||
    typeof IntersectionObserver === "undefined" ||
    alreadyShowing(el)
  ) {
    // Show the final state immediately - no animation, no delay, no
    // partial/hidden state ever visible.
    markRevealed(key, identity);
    Object.assign(el.style, preset.final as Record<string, string>);
    onReveal();
    return undefined;
  }

  // Set the pre-reveal state synchronously, before the browser paints
  // (callers run this in a layout effect), so there's no flash of the
  // final (visible) state before the animation takes over.
  Object.assign(el.style, preset.initial as Record<string, string>);

  // A shared IntersectionObserver (one per distinct threshold, not one
  // per Figure/GridItem instance) - see intersectionObserverPool.ts's
  // own comment for why. Behavior is identical to a dedicated observer
  // for this one-shot use case: reveal once, then stop watching.
  return observeOnce(el, 0.15, () => {
    markRevealed(key, identity);
    onReveal();
    // Both the WAAPI animation itself AND the inline style it leaves
    // behind assert authority over opacity/transform that outranks
    // ordinary CSS - including Card.css's own `:hover` lift/zoom rules
    // - for as long as either lingers (confirmed via motion-dom's own
    // type defs: the returned controls are backed by a native
    // Animation, not a plain style write). Once the reveal finishes,
    // release BOTH: cancel the animation (drops the WAAPI-level
    // override) and remove the inline properties set above (drops the
    // inline-style-level override) - so CSS (including a later
    // `:hover`) regains normal authority. Safe/seamless: `preset.final`
    // (opacity 1, transform none) is identical to plain CSS's own
    // initial values, so there is nothing to visually snap back to.
    const release = () => {
      el.style.removeProperty("opacity");
      el.style.removeProperty("transform");
    };
    try {
      const controls = animate(
        el,
        {
          opacity: [0, 1],
          transform: [preset.initial.transform ?? "none", "none"],
        },
        {
          // Material Design's "standard" easing as a bezier tuple -
          // smooth, monotonic deceleration, no overshoot - matching
          // the curve used for hover transitions elsewhere in this
          // project.
          duration: 0.5,
          ease: [0.4, 0, 0.2, 1],
          // The freshest delay as of the moment this element actually
          // revealed, not a value captured once at mount.
          delay: getDelay(),
        },
      );
      controls.finished
        .then(() => {
          controls.cancel();
          release();
        })
        // A cancelled/interrupted animation rejects `finished` - never a
        // reason to leave stale inline styles behind either.
        .catch(release);
    } catch {
      // No animation support: never leave the element hidden.
      release();
    }
  });
}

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
