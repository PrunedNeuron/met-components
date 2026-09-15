/**
 * Resolves whether a Figure-like item's lightbox interaction is active,
 * folding in the deprecated `clickAction` alias - shared by `Figure.tsx`
 * and FigureGrid's legacy `images`-array `GridItem`, which needs the exact
 * same resolution for its own per-item `lightbox` field (design.md's
 * Figure/FigureGrid convergence: the two authoring paths must resolve
 * lightbox intent identically, not via two independently-drifting copies
 * of this logic).
 *
 * `clickAction` is only ever consulted when `lightbox` itself is
 * completely absent; its `"none"`/`"lightbox"` values map to explicit
 * false/true so a written `clickAction="none"` counts as a genuine,
 * deliberate "off" the same way `lightbox={false}` would - not "nothing
 * was specified either way". `??` is used throughout deliberately: it
 * only ever substitutes on `null`/`undefined`, never on a real, present
 * `false` - an explicit false must never collapse into "unspecified"
 * (design.md §20).
 */
export function resolveLightboxIntent({
  lightbox,
  clickAction,
  fallback,
}: {
  lightbox?: boolean;
  clickAction?: "none" | "lightbox";
  fallback: boolean;
}): boolean {
  const explicit: boolean | undefined =
    lightbox ??
    (clickAction === undefined ? undefined : clickAction === "lightbox");
  return explicit ?? fallback;
}
