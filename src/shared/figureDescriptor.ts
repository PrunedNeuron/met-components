/**
 * A Figure's read-only, gallery-relevant resolved state - design.md §32's
 * "Child state protocol". This is the shape carried by the
 * `met-figure-state-change` CustomEvent's `detail` (see figureEvents.ts) -
 * a browser-level component contract a parent (FigureGrid, once its own
 * slotted-composition phase lands) can read without reaching into a
 * child Figure's Shadow DOM or depending on React context, since a
 * Figure may be updated through JavaScript properties as well as
 * attributes and some of this is derived, not just a passthrough of a
 * single prop.
 */
export type FigureDescriptor = {
  src: string;
  fullSrc?: string;
  /** Always resolved - see Figure.tsx's own alt-text derivation (explicit alt, else a plain-text derivation of caption/title, else ""). */
  alt: string;
  /** Natural aspect ratio, once known - see figureEvents.ts's separate `met-figure-metrics` event for how this becomes available after image load. */
  ratio?: number;

  title?: string;
  caption?: string;

  /** Sanitized HTML for the lightbox caption specifically - already resolved through Figure's own lightboxCaption/hideLightboxCaption/showLightboxCaption precedence, so a consumer never has to re-derive that logic. */
  lightboxCaptionHtml?: string;
  captionAlign?: "left" | "center" | "right";

  /** Resolved booleans/numbers - already past Figure's own explicit-intent-vs-default resolution (design.md §20), never `undefined`. */
  lightbox: boolean;
  zoomable: boolean;
  maxZoom: number;
};

/**
 * Resolves a Figure's descriptor `ratio` per design.md §17's priority
 * order (explicit `ratio` > `intrinsicWidth`/`intrinsicHeight` > unknown
 * until the `met-figure-metrics` event reports the real loaded natural
 * ratio - see Figure.tsx's own image `onLoad` handler). `ratio` is a CSS
 * `aspect-ratio` string (`"16/9"`), not already a number, since that's
 * the public prop's own documented shape - parsed here rather than
 * changing what the prop itself accepts.
 */
export function resolveDescriptorRatio(
  ratio: string | undefined,
  intrinsicWidth: number | undefined,
  intrinsicHeight: number | undefined,
): number | undefined {
  const fromRatio = parseCssRatio(ratio);
  if (fromRatio !== undefined) return fromRatio;
  if (
    intrinsicWidth !== undefined &&
    intrinsicHeight !== undefined &&
    intrinsicWidth > 0 &&
    intrinsicHeight > 0
  ) {
    return intrinsicWidth / intrinsicHeight;
  }
  return undefined;
}

function parseCssRatio(ratio: string | undefined): number | undefined {
  if (!ratio) return undefined;
  const match = /^\s*(\d+(?:\.\d+)?)\s*\/\s*(\d+(?:\.\d+)?)\s*$/.exec(ratio);
  if (!match?.[1] || !match[2]) return undefined;
  const width = Number(match[1]);
  const height = Number(match[2]);
  if (!(width > 0) || !(height > 0)) return undefined;
  return width / height;
}
