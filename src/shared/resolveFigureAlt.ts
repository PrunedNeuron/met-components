import { toPlainText } from "./plainText";

/**
 * Figure's accessible-alt-text resolution, shared between a standalone/
 * nested `<met-figure>` (`Figure.tsx`) and a legacy `images`-array
 * `FigureGrid` item (`figure-grid/FigureGrid.tsx`'s `GridItem`) - these
 * used to independently reimplement this, and had actually drifted: a
 * `GridItem` with no `alt` fell straight to `""` (silently treated as
 * decorative) even when a `caption`/`title` was present and could have
 * supplied a real derived alt, exactly what a standalone Figure with the
 * identical props would NOT do. One shared function is what keeps that
 * from silently reappearing the next time either caller changes.
 *
 * `decorative` overrides everything unconditionally, regardless of what
 * `alt`/`caption`/`title` would otherwise resolve to - the standard,
 * correct way to mark an image as decorative for assistive tech. An
 * explicit `alt=""` (`alt !== undefined`, deliberately not `alt || ...`)
 * is a real, present, deliberate value - "this image has no useful alt
 * text" - distinct from `alt` simply being omitted, and must never
 * collapse into the caption/title fallback (`||` would wrongly do that,
 * since `""` is falsy). `caption`/`title` may contain raw HTML (rich
 * captions); `toPlainText` strips it to read-aloud-safe words rather than
 * letting literal markup reach an `alt` attribute, where a screen reader
 * would announce it as text.
 */
export function resolveFigureAlt(props: {
  alt?: string;
  caption?: string;
  title?: string;
  decorative?: boolean;
}): string {
  if (props.decorative) return "";
  if (props.alt !== undefined) return props.alt;
  return toPlainText(props.caption ?? props.title ?? "");
}

// Warned about at most once per distinct `src`, not once globally and not
// on every re-render - a Figure/GridItem legitimately re-renders for
// reasons having nothing to do with authoring (e.g. the image finishing
// loading), so warning unconditionally on every render would spam the
// console far more than the one real authoring mistake this is meant to
// flag once. `src` (rather than a counter or a ref) is what makes "once"
// meaningful across many distinct instances on a real wiki page, and
// sharing this one set (not a separate one per caller) means a legacy
// `images` entry and a standalone/nested Figure with the identical `src`
// only ever warn once between them, not twice.
const warnedMissingAltTextSrcs = new Set<string>();

/**
 * Dev-time-only diagnostic: an image with no accessible text at all (and
 * not deliberately marked decorative) is a routine authoring mistake
 * worth surfacing, without ever preventing the figure from rendering -
 * this project's established "warn, don't break" policy. `tagName` names
 * the actual element/context in the warning text (`<met-figure>` vs. an
 * `<met-figure-grid>` legacy `images` entry), so the message points at
 * the right place to fix regardless of which caller triggered it.
 */
export function warnIfMissingFigureAltText(
  tagName: string,
  props: {
    src: string;
    alt?: string;
    caption?: string;
    title?: string;
    decorative?: boolean;
  },
): void {
  if (
    props.decorative ||
    props.alt !== undefined ||
    props.caption ||
    props.title ||
    warnedMissingAltTextSrcs.has(props.src)
  ) {
    return;
  }
  warnedMissingAltTextSrcs.add(props.src);
  console.warn(
    `${tagName} src="${props.src}": no alt, caption, or title given - this image has no accessible text for screen readers. Add one of those, or set "decorative" if the image conveys no information on its own.`,
  );
}
