import { useEffect } from "react";
import { loadKatexCss } from "./katexStyles";
import { MATH_FONT } from "./mathConfig";

/**
 * Proactively starts warming up whichever math engine build.config.yaml's
 * math.font selects (see mathConfig.ts), as soon as ANY caption text on
 * this instance (on-page, per-item, or lightbox-only) might contain math -
 * rather than waiting for RichCaption's own per-render trigger, which
 * would only fire for whichever caption text actually gets RENDERED
 * first. Fire-and-forget: this only warms the module/CSS cache ahead of
 * time (RichCaption's own effect awaits the same loader independently and
 * adopts the result into its shadow root once it actually renders math -
 * see mathRenderer.ts/RichCaption.tsx), so nothing here needs to trigger a
 * re-render when the load finishes.
 *
 * Used to need a KaTeX-specific forceRerender: Lightbox.tsx's CSS used to
 * be built via synchronous string concatenation for its
 * portal-to-document.body content (getCachedKatexCss() - see
 * katexStyles.ts), which could only pick up a still-in-flight load via a
 * re-render. Phase 7's native-<dialog> migration removed that portal -
 * the lightbox is a normal shadow-root descendant now, so RichCaption's
 * own adoptIntoShadowRoot handles it exactly like an on-page caption, and
 * this hook no longer needs to know anything happened at all.
 *
 * Was previously KaTeX-only (useKatexPreload.ts) and previously
 * duplicated, identically, in both Figure.tsx and FigureGrid.tsx before
 * that - see PROJECT_PLAN.md §5 Phase 2/Phase 6.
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
