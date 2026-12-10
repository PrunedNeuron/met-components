import { type RefObject, useLayoutEffect, useRef } from "react";

/**
 * Glides the tab set's height from the old panel's to the new one's when
 * the selection changes, so the content below moves smoothly instead of
 * jumping. The height is tracked continuously (ResizeObserver), read again
 * right after the commit that swaps panels, and the difference animated
 * with the Web Animations API on the wrapper, clipped on the block axis
 * only (the strip's horizontal overflow and the sticky dock are not cut).
 * Off for `transition="none"` and under reduced motion; never on the
 * first render.
 */
export function usePanelHeightMorph(
  wrapperRef: RefObject<HTMLElement | null>,
  activeKey: string | undefined,
  enabled: boolean,
): void {
  const lastHeight = useRef(0);
  const lastKey = useRef(activeKey);
  // The running glide. Not tied to an effect cleanup: a follow-up commit
  // for the same selection must not cut it short - only a new glide (or
  // unmounting) does.
  const glide = useRef<Animation | undefined>(undefined);

  const observed = useRef<
    { el: HTMLElement; observer: ResizeObserver } | undefined
  >(undefined);
  // The wrapper can appear after the first render (the unenhanced branch
  // renders a bare <slot>), so re-attach whenever the element changes.
  useLayoutEffect(() => {
    const wrapper = wrapperRef.current;
    if (observed.current?.el === wrapper) return;
    observed.current?.observer.disconnect();
    observed.current = undefined;
    if (!wrapper || typeof ResizeObserver === "undefined") return;
    lastHeight.current = wrapper.offsetHeight;
    const observer = new ResizeObserver(() => {
      lastHeight.current = wrapper.offsetHeight;
    });
    observer.observe(wrapper);
    observed.current = { el: wrapper, observer };
  });
  useLayoutEffect(
    () => () => {
      observed.current?.observer.disconnect();
      observed.current = undefined;
    },
    [],
  );

  useLayoutEffect(() => {
    const wrapper = wrapperRef.current;
    const changed = lastKey.current !== activeKey;
    lastKey.current = activeKey;
    if (!wrapper || !changed || !enabled) return;
    // A glide still running pins the wrapper's height: start the next one
    // from where it is on screen now, and cancel it before measuring the
    // new panel's natural height (offsetHeight would read the pinned,
    // intermediate size).
    const running = glide.current?.playState === "running";
    const from = running
      ? wrapper.getBoundingClientRect().height
      : lastHeight.current;
    glide.current?.cancel();
    glide.current = undefined;
    const to = wrapper.offsetHeight;
    lastHeight.current = to;
    if (
      !from ||
      Math.abs(from - to) < 2 ||
      typeof wrapper.animate !== "function" ||
      window.matchMedia?.("(prefers-reduced-motion: reduce)").matches
    )
      return;
    const style = getComputedStyle(wrapper);
    const duration =
      cssTimeMs(style.getPropertyValue("--met-tabs-height-duration")) ?? 320;
    const easing =
      style.getPropertyValue("--met-tabs-height-easing").trim() ||
      "cubic-bezier(0.22, 1, 0.36, 1)";
    glide.current = wrapper.animate(
      [
        { blockSize: `${from}px`, overflowY: "clip" },
        { blockSize: `${to}px`, overflowY: "clip" },
      ],
      { duration, easing },
    );
  }, [wrapperRef, activeKey, enabled]);
  useLayoutEffect(() => () => glide.current?.cancel(), []);
}

/** A CSS `<time>` (`320ms`, `.32s`) in milliseconds; undefined if unparsable. */
function cssTimeMs(value: string): number | undefined {
  const match = /^\s*(-?[\d.]+)(ms|s)\s*$/.exec(value);
  if (!match) return undefined;
  const n = Number.parseFloat(match[1] ?? "");
  if (!Number.isFinite(n)) return undefined;
  return match[2] === "s" ? n * 1000 : n;
}
