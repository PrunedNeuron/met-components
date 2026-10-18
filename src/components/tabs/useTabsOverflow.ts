import { useCallback, useLayoutEffect, useState } from "react";
import { prefersReducedMotion } from "../../shared/prefersReducedMotion";

export type UseTabsOverflowResult = {
  /** Attach to the scrollable tablist wrapper - a callback ref, not a plain `useRef`, since the scroller may not exist on this component's very first commit (see `useJustifiedLayout.ts`'s own identical reasoning). */
  scrollerRef: (node: HTMLElement | null) => void;
  /** Attach to the tablist itself (`.met-tabs__tablist`) - observed alongside the scroller so a live tab-list content change (a tab added, a label lengthening) that grows `scrollWidth` without changing the scroller's own box still triggers a re-measure. */
  tablistRef: (node: HTMLElement | null) => void;
  /** Whether the tablist genuinely overflows its own available width right now. */
  isOverflowing: boolean;
  /** Whether the strip is currently scrolled away from its start. */
  canScrollStart: boolean;
  /** Whether the strip has more content past its current end. */
  canScrollEnd: boolean;
  scrollByDirection: (direction: "start" | "end") => void;
};

export type TabsOverflowMeasurement = {
  isOverflowing: boolean;
  canScrollStart: boolean;
  canScrollEnd: boolean;
};

/**
 * The pure overflow/scroll-position formula itself, extracted so it can
 * also be read synchronously OUTSIDE this hook's own React state (Tabs.tsx's
 * `scroll-active` effect needs a FRESH read of "will an edge control's own
 * reserved clearance apply here" at a moment before this hook's
 * `useLayoutEffect` below has necessarily committed that state yet - see
 * that effect's own comment). Both call sites now share this one formula
 * instead of maintaining it twice.
 */
export function measureTabsOverflow(
  scrollerEl: HTMLElement,
  orientation: "horizontal" | "vertical",
): TabsOverflowMeasurement {
  if (orientation === "vertical") {
    const overflowing = scrollerEl.scrollHeight > scrollerEl.clientHeight + 1;
    return {
      isOverflowing: overflowing,
      canScrollStart: scrollerEl.scrollTop > 1,
      canScrollEnd:
        scrollerEl.scrollTop + scrollerEl.clientHeight <
        scrollerEl.scrollHeight - 1,
    };
  }
  const overflowing = scrollerEl.scrollWidth > scrollerEl.clientWidth + 1;
  if (isRtl(scrollerEl)) {
    const maxNegativeScroll = -(
      scrollerEl.scrollWidth - scrollerEl.clientWidth
    );
    return {
      isOverflowing: overflowing,
      canScrollStart: scrollerEl.scrollLeft < -1,
      canScrollEnd: scrollerEl.scrollLeft > maxNegativeScroll + 1,
    };
  }
  return {
    isOverflowing: overflowing,
    canScrollStart: scrollerEl.scrollLeft > 1,
    canScrollEnd:
      scrollerEl.scrollLeft + scrollerEl.clientWidth <
      scrollerEl.scrollWidth - 1,
  };
}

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
 * equivalents instead. The horizontal case is RTL-aware: every evergreen
 * browser has since converged on the "negative `scrollLeft`" model (0 = the
 * visual start/right edge, increasingly negative toward the visual end/left
 * edge), so `measure()`/`scrollByDirection()` below branch on the scroller's
 * own resolved `direction` rather than assuming LTR's plain positive-origin
 * math; the vertical axis has no such ambiguity (block-axis scroll position
 * is unambiguous regardless of writing direction), so it needs no branch.
 */
export function useTabsOverflow(
  orientation: "horizontal" | "vertical" = "horizontal",
): UseTabsOverflowResult {
  const [scrollerEl, setScrollerEl] = useState<HTMLElement | null>(null);
  const [tablistEl, setTablistEl] = useState<HTMLElement | null>(null);
  const [isOverflowing, setIsOverflowing] = useState(false);
  const [canScrollStart, setCanScrollStart] = useState(false);
  const [canScrollEnd, setCanScrollEnd] = useState(false);

  const scrollerRef = useCallback((node: HTMLElement | null) => {
    setScrollerEl(node);
  }, []);
  const tablistRef = useCallback((node: HTMLElement | null) => {
    setTablistEl(node);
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
      const result = measureTabsOverflow(scrollerEl, orientation);
      setIsOverflowing(result.isOverflowing);
      setCanScrollStart(result.canScrollStart);
      setCanScrollEnd(result.canScrollEnd);
    }

    measure();

    // One `ResizeObserver` instance (this hook's own full budget), two
    // observed targets: the scroller's own box (its available width
    // changing) and the tablist's own content box (its own content
    // growing - a tab added, a label lengthening - without the scroller's
    // box itself changing at all, which would otherwise leave `measure()`
    // stale until an unrelated resize/scroll happened to also run it).
    const resizeObserver = new ResizeObserver(measure);
    resizeObserver.observe(scrollerEl);
    if (tablistEl) resizeObserver.observe(tablistEl);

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
  }, [scrollerEl, tablistEl, orientation]);

  const scrollByDirection = useCallback(
    (direction: "start" | "end") => {
      if (!scrollerEl) return;
      const behavior = prefersReducedMotion() ? "auto" : "smooth";
      if (orientation === "vertical") {
        const amount =
          scrollerEl.clientHeight * 0.8 * (direction === "start" ? -1 : 1);
        scrollerEl.scrollBy({ top: amount, behavior });
        return;
      }
      const sign = direction === "start" ? -1 : 1;
      // In the negative-`scrollLeft` RTL model, "start" (toward the visual
      // right/0) must INCREASE `scrollLeft`, and "end" (toward the visual
      // left, increasingly negative) must decrease it - the opposite of
      // LTR's plain sign.
      const rtlAdjustedSign = isRtl(scrollerEl) ? -sign : sign;
      const amount = scrollerEl.clientWidth * 0.8 * rtlAdjustedSign;
      scrollerEl.scrollBy({ left: amount, behavior });
    },
    [scrollerEl, orientation],
  );

  return {
    scrollerRef,
    tablistRef,
    isOverflowing,
    canScrollStart,
    canScrollEnd,
    scrollByDirection,
  };
}

/** Resolves the scroller's own inherited CSS `direction` - correctly reflects a `dir="rtl"`/`direction: rtl` set on any light-DOM ancestor, since `direction` is an inherited property that crosses the shadow boundary the normal CSS-inheritance way. */
function isRtl(scrollerEl: HTMLElement): boolean {
  return getComputedStyle(scrollerEl).direction === "rtl";
}
