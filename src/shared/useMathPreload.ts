import { useEffect } from "react";

/**
 * Fire-and-forget: starts warming up the MathJax engine as soon as any caption text on this
 * instance might contain math, rather than waiting for RichCaption's own
 * per-render trigger (which only fires for whichever caption actually
 * renders first). Only warms the module cache - RichCaption's own
 * effect independently awaits the same loader and adopts the result once
 * it actually renders math, so nothing here needs to trigger a re-render.
 */
export function useMathPreload(mightNeedMath: boolean): void {
  useEffect(() => {
    if (!mightNeedMath) return;
    // Only a warm-up: a failure here resurfaces (and is reported) when a
    // caption actually renders math, so it is just kept from becoming an
    // unhandled rejection.
    const ignore = () => {};
    import("./mathjax/engine")
      .then(({ warmUpEngine }) => warmUpEngine())
      .catch(ignore);
  }, [mightNeedMath]);
}
