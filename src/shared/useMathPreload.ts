import { useEffect, useState } from "react";
import { loadKatexCss } from "./katexStyles";
import { MATH_FONT } from "./mathConfig";

/**
 * Proactively starts warming up whichever math engine build.config.yaml's
 * math.font selects (see mathConfig.ts), as soon as ANY caption text on
 * this instance (on-page, per-item, or lightbox-only) might contain math -
 * rather than waiting for RichCaption's own per-render trigger, which
 * would only fire for whichever caption text actually gets RENDERED
 * first. The lightbox's own CSS is built via synchronous string
 * concatenation (see shared/Lightbox.tsx), so it can't await a promise
 * mid-render - triggering the load here, at mount, gives it the whole
 * time between page load and the user actually opening the lightbox to
 * complete.
 *
 * Was previously KaTeX-only (useKatexPreload.ts) and previously
 * duplicated, identically, in both Figure.tsx and FigureGrid.tsx before
 * that - see PROJECT_PLAN.md §5 Phase 2/Phase 6.
 */
export function useMathPreload(mightNeedMath: boolean): void {
  const [, forceRerender] = useState(0);
  useEffect(() => {
    if (!mightNeedMath) return;

    if (MATH_FONT) {
      // No forceRerender here: unlike KaTeX's getCachedKatexCss() (a
      // synchronous read Lightbox.tsx depends on picking up via a
      // re-render), nothing in this codebase reads MathJax's engine
      // state synchronously - RichCaption's own effect discovers and
      // adopts its CSS directly once a render actually happens (see
      // mathjax/engine.ts), so there's nothing here for a re-render to
      // usefully surface.
      import("./mathjax/engine").then(({ warmUpEngine }) => warmUpEngine());
      return;
    }

    let cancelled = false;
    loadKatexCss().then(() => {
      if (!cancelled) forceRerender((n) => n + 1);
    });
    return () => {
      cancelled = true;
    };
  }, [mightNeedMath]);
}
