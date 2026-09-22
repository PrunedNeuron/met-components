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
 *
 * `orientation` switches which axis is measured/scrolled - `"horizontal"`
 * (the default) tracks `scrollLeft`/`scrollWidth`/`clientWidth`, exactly as
 * before; `"vertical"` (the side-tablist layout) tracks the block-axis
 * equivalents instead. Deliberately NOT attempting any RTL-aware inversion
 * of horizontal `scrollLeft` semantics here - real browsers have long
 * disagreed on its sign/origin in an RTL writing mode, and "the tab strip
 * still scrolls and the edge controls still work, just via the browser's
 * own native `scrollLeft` behavior" is an acceptable, non-regressive
 * baseline; the vertical axis has no such ambiguity (block-axis scroll
 * position is unambiguous regardless of writing direction), so it's
 * implemented exactly, not approximated.
 */
export function useTabsOverflow(
  orientation: "horizontal" | "vertical" = "horizontal",
): UseTabsOverflowResult {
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
      if (orientation === "vertical") {
        const overflowing =
          scrollerEl.scrollHeight > scrollerEl.clientHeight + 1;
        setIsOverflowing(overflowing);
        setCanScrollStart(scrollerEl.scrollTop > 1);
        setCanScrollEnd(
          scrollerEl.scrollTop + scrollerEl.clientHeight <
            scrollerEl.scrollHeight - 1,
        );
        return;
      }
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
  }, [scrollerEl, orientation]);

  const scrollByDirection = useCallback(
    (direction: "start" | "end") => {
      if (!scrollerEl) return;
      const behavior = window.matchMedia("(prefers-reduced-motion: reduce)")
        .matches
        ? "auto"
        : "smooth";
      if (orientation === "vertical") {
        const amount =
          scrollerEl.clientHeight * 0.8 * (direction === "start" ? -1 : 1);
        scrollerEl.scrollBy({ top: amount, behavior });
        return;
      }
      const amount =
        scrollerEl.clientWidth * 0.8 * (direction === "start" ? -1 : 1);
      scrollerEl.scrollBy({ left: amount, behavior });
    },
    [scrollerEl, orientation],
  );

  return {
    scrollerRef,
    isOverflowing,
    canScrollStart,
    canScrollEnd,
    scrollByDirection,
  };
}
