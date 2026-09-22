import { useCallback, useLayoutEffect, useState } from "react";

export type UseTabsOverflowResult = {
  /** Attach to the scrollable tablist wrapper - a callback ref, not a plain `useRef`, since the scroller may not exist on this component's very first commit (see `useJustifiedLayout.ts`'s own identical reasoning). */
  scrollerRef: (node: HTMLElement | null) => void;
  /** Whether the tablist genuinely overflows its own available width right now. */
  isOverflowing: boolean;
  /** Whether the strip is currently scrolled away from its start. */
  canScrollStart: boolean;
  /** Whether the strip has more content past its current end. */
  canScrollEnd: boolean;
  scrollByDirection: (direction: "start" | "end") => void;
};

/**
 * Overflow/scroll-position tracking for the tab strip (TABS.md §7) - one
 * `ResizeObserver` (this instance's own budget in full - matches the
 * "at most one ResizeObserver per Tabs instance" performance target) plus
 * one passive, rAF-coalesced `scroll` listener on the scroller itself
 * (never per-tab, per that same section's own requirement).
 */
export function useTabsOverflow(): UseTabsOverflowResult {
  const [scrollerEl, setScrollerEl] = useState<HTMLElement | null>(null);
  const [isOverflowing, setIsOverflowing] = useState(false);
  const [canScrollStart, setCanScrollStart] = useState(false);
  const [canScrollEnd, setCanScrollEnd] = useState(false);

  const scrollerRef = useCallback((node: HTMLElement | null) => {
    setScrollerEl(node);
  }, []);

  useLayoutEffect(() => {
    if (!scrollerEl) {
      setIsOverflowing(false);
      setCanScrollStart(false);
      setCanScrollEnd(false);
      return;
    }

    function measure() {
      if (!scrollerEl) return;
      const overflowing = scrollerEl.scrollWidth > scrollerEl.clientWidth + 1;
      setIsOverflowing(overflowing);
      setCanScrollStart(scrollerEl.scrollLeft > 1);
      setCanScrollEnd(
        scrollerEl.scrollLeft + scrollerEl.clientWidth <
          scrollerEl.scrollWidth - 1,
      );
    }

    measure();

    const resizeObserver = new ResizeObserver(measure);
    resizeObserver.observe(scrollerEl);

    let rafId: number | null = null;
    function handleScroll() {
      if (rafId !== null) return;
      rafId = requestAnimationFrame(() => {
        rafId = null;
        measure();
      });
    }
    scrollerEl.addEventListener("scroll", handleScroll, { passive: true });

    return () => {
      resizeObserver.disconnect();
      scrollerEl.removeEventListener("scroll", handleScroll);
      if (rafId !== null) cancelAnimationFrame(rafId);
    };
  }, [scrollerEl]);

  const scrollByDirection = useCallback(
    (direction: "start" | "end") => {
      if (!scrollerEl) return;
      const amount =
        scrollerEl.clientWidth * 0.8 * (direction === "start" ? -1 : 1);
      scrollerEl.scrollBy({
        left: amount,
        behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches
          ? "auto"
          : "smooth",
      });
    },
    [scrollerEl],
  );

  return {
    scrollerRef,
    isOverflowing,
    canScrollStart,
    canScrollEnd,
    scrollByDirection,
  };
}
