import { useEffect, useState } from "react";
import { loadKatexCss } from "./katexStyles";

/**
 * Proactively starts loading KaTeX's CSS as soon as ANY caption text on
 * this instance (on-page, per-item, or lightbox-only) might contain math,
 * rather than waiting for RichCaption's own per-render trigger - which
 * would only fire for whichever caption text actually gets RENDERED
 * first. The lightbox's own CSS is built via synchronous string
 * concatenation (see shared/Lightbox.tsx), so it can't await a promise
 * mid-render - triggering the load here, at mount, gives it the whole
 * time between page load and the user actually opening the lightbox to
 * complete. The returned re-render trigger has no meaningful value of
 * its own; its only job is forcing a fresh read of the now-cached KaTeX
 * CSS (getCachedKatexCss()) once loading finishes.
 *
 * Was previously duplicated, identically, in both Figure.tsx and
 * FigureGrid.tsx - one more instance of the same-change-in-two-places
 * pattern this refactor exists to remove (see PROJECT_PLAN.md §5 Phase 2).
 */
export function useKatexPreload(mightNeedKatex: boolean): void {
  const [, forceRerender] = useState(0);
  useEffect(() => {
    if (!mightNeedKatex) return;
    let cancelled = false;
    loadKatexCss().then(() => {
      if (!cancelled) forceRerender((n) => n + 1);
    });
    return () => {
      cancelled = true;
    };
  }, [mightNeedKatex]);
}
