import { useEffect } from "react";
import { loadKatexCss } from "./katexStyles";
import { MATH_FONT } from "./mathConfig";

/**
 * Fire-and-forget: starts warming up whichever math engine
 * `build.config.yaml` selects as soon as any caption text on this
 * instance might contain math, rather than waiting for RichCaption's own
 * per-render trigger (which only fires for whichever caption actually
 * renders first). Only warms the module/CSS cache - RichCaption's own
 * effect independently awaits the same loader and adopts the result once
 * it actually renders math, so nothing here needs to trigger a re-render.
 */
export function useMathPreload(mightNeedMath: boolean): void {
  useEffect(() => {
    if (!mightNeedMath) return;
    if (MATH_FONT) {
      import("./mathjax/engine").then(({ warmUpEngine }) => warmUpEngine());
    } else {
      loadKatexCss();
    }
  }, [mightNeedMath]);
}
