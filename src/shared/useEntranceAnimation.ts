import { animate } from "motion/mini";
import { useEffect, useRef } from "react";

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

type Reveal = () => void;
const reveals = new Map<Element, Reveal>();
let sharedObserver: IntersectionObserver | undefined;

function observer(): IntersectionObserver {
  sharedObserver ??= new IntersectionObserver(
    (entries) => {
      for (const entry of entries) {
        if (!entry.isIntersecting) continue;
        const reveal = reveals.get(entry.target);
        if (!reveal) continue;
        reveals.delete(entry.target);
        sharedObserver?.unobserve(entry.target);
        reveal();
      }
      if (reveals.size === 0) {
        sharedObserver?.disconnect();
        sharedObserver = undefined;
      }
    },
    { threshold: 0.15 },
  );
  return sharedObserver;
}

function observeOnce(element: Element, reveal: Reveal): () => void {
  reveals.set(element, reveal);
  observer().observe(element);
  return () => {
    if (!reveals.delete(element)) return;
    sharedObserver?.unobserve(element);
    if (reveals.size === 0) {
      sharedObserver?.disconnect();
      sharedObserver = undefined;
    }
  };
}

/**
 * Reveals an element with a real spring-physics animation (via Motion) the
 * first time it scrolls into view - opt-in, and off by default (`"none"`
 * does nothing, no observer is even created). Uses the browser's native
 * IntersectionObserver for the "has it scrolled into view" detection
 * rather than pulling in a library helper for that part - the platform
 * already does this for free, so there's no reason to ship bytes for it.
 *
 * `delaySeconds` supports staggering a list of elements (see FigureGrid).
 */
export function useEntranceAnimation<T extends HTMLElement>(
  style: AnimationStyle,
  delaySeconds = 0,
) {
  const ref = useRef<T>(null);

  useEffect(() => {
    const el = ref.current;
    if (!el || style === "none") return;

    const reduceMotion =
      typeof window.matchMedia === "function" &&
      window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const preset = PRESETS[style];

    if (reduceMotion) {
      // Show the final state immediately - no animation, no delay, no
      // partial/hidden state ever visible to someone who asked for less
      // motion.
      Object.assign(el.style, preset.final as Record<string, string>);
      return;
    }

    // Set the pre-reveal state synchronously, before the browser paints,
    // so there's no flash of the final (visible) state before the
    // animation takes over.
    Object.assign(el.style, preset.initial as Record<string, string>);

    return observeOnce(el, () => {
      animate(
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
          delay: delaySeconds,
        },
      );
    });
  }, [style, delaySeconds]);

  return ref;
}
