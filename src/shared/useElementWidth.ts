import { useLayoutEffect, useState } from "react";

/**
 * The content-box width of `el`, kept current with a ResizeObserver; 0
 * until measured (or without an element). Measured in a layout effect, so
 * a component switching its layout on this width does so before the
 * first paint, without a visible jump.
 */
export function useElementWidth(el: Element | null | undefined): number {
  const [width, setWidth] = useState(0);
  useLayoutEffect(() => {
    if (!el) return;
    setWidth(el.getBoundingClientRect().width);
    if (typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver((entries) => {
      const entry = entries[entries.length - 1];
      if (entry) setWidth(entry.contentRect.width);
    });
    observer.observe(el);
    return () => observer.disconnect();
  }, [el]);
  return width;
}
