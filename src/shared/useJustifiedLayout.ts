import { useCallback, useLayoutEffect, useMemo, useState } from "react";
import { computeJustifiedLayout, type JustifiedBox } from "./justifiedLayout";

export type UseJustifiedLayoutResult = {
  /** Attach to the element whose actual rendered width drives the layout - see this hook's own comment. */
  containerRef: (node: HTMLElement | null) => void;
  /** `[]` before the container's width is known at all (the very first render, pre-layout, or before the ref's element actually exists yet) - the caller falls back to an unmeasured/ungrid layout for that. */
  rows: JustifiedBox[][];
};

/**
 * The DOM-measuring half of `justifiedLayout.ts`'s pure algorithm -
 * `computeJustifiedLayout` itself has no way to know a container's
 * actual rendered pixel width (a browser-layout fact, never available
 * from props/render alone), so this is what actually measures it, via
 * `ResizeObserver` on the returned `containerRef` - the same "measure a
 * ref, react to its resizing" pattern `Figure.tsx`'s own
 * `imgHasNoIntrinsicSize` `ResizeObserver` effect already uses, applied
 * here to the whole grid's items container instead of one image.
 *
 * `containerRef` is a callback ref, deliberately not a plain
 * `useRef`/`useLayoutEffect([])` pair - a `FigureGrid` using this in
 * slotted-composition mode (design.md §31) doesn't actually render its
 * real `<ul>` on the very first commit at all: before
 * `useFigureChildren` has detected any children, `hasSlottedChildren` is
 * still `false` and `validImages` is still empty, so that first render
 * is FigureGrid's own "no images provided" error state instead - the
 * real container only appears on a LATER render, once children are
 * found. A one-time `useLayoutEffect([])` reading `containerRef.current`
 * would permanently miss it (empty deps means it never re-runs to
 * retry), silently leaving justified layout broken for the rest of that
 * instance's life. A callback ref has no such assumption: React calls it
 * with the real node the moment it actually mounts, whenever that is,
 * and with `null` on unmount - this hook's own effect keys off that
 * value (`containerEl` state, not a ref) so it (re)attaches the
 * `ResizeObserver` correctly no matter which render actually produces
 * the element.
 */
export function useJustifiedLayout(
  ratios: readonly number[],
  targetRowHeight: number,
  gap: number,
): UseJustifiedLayoutResult {
  const [containerEl, setContainerEl] = useState<HTMLElement | null>(null);
  const [containerWidth, setContainerWidth] = useState(0);

  const containerRef = useCallback((node: HTMLElement | null) => {
    setContainerEl(node);
  }, []);

  useLayoutEffect(() => {
    if (!containerEl) {
      setContainerWidth(0);
      return;
    }

    // Measured once synchronously (still before paint, in this layout
    // effect): the ResizeObserver's first callback only arrives after the
    // first frame, which painted the layout unsized - images at their
    // natural size for a frame, then snapping into rows. offsetWidth, not
    // getBoundingClientRect(): an entrance animation may be scaling the
    // element, and the layout needs its untransformed width.
    const initialWidth = containerEl.offsetWidth;
    if (initialWidth > 0) setContainerWidth(initialWidth);

    const observer = new ResizeObserver((entries) => {
      const entry = entries[0];
      if (!entry) return;
      const width =
        entry.borderBoxSize?.[0]?.inlineSize ?? entry.contentRect.width;
      setContainerWidth(width);
    });
    observer.observe(containerEl);

    return () => observer.disconnect();
  }, [containerEl]);

  // Callers build `ratios` fresh every render; keyed on its contents so an
  // unrelated re-render (lightbox navigation, a child sync) reuses the
  // previous layout and its row/box identities.
  const ratioSignature = ratios.join(",");
  // biome-ignore lint/correctness/useExhaustiveDependencies: `ratios` is represented by ratioSignature (its exact contents).
  const rows = useMemo(
    () =>
      containerWidth > 0
        ? computeJustifiedLayout(ratios, containerWidth, targetRowHeight, gap)
        : [],
    [ratioSignature, containerWidth, targetRowHeight, gap],
  );

  return { containerRef, rows };
}
