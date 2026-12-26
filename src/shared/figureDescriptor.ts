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
  /** The label on the image, shown in the lightbox too. */
  badge?: string;

  /** Sanitized HTML for the lightbox caption specifically - already resolved through Figure's own lightboxCaption/hideLightboxCaption/showLightboxCaption precedence, so a consumer never has to re-derive that logic. */
  lightboxCaptionHtml?: string;
  captionAlign?: "left" | "center" | "right" | "justify";
  /** This Figure's resolved `captionTextWrap` - see FrameProps' own doc. */
  captionTextWrap?: "wrap" | "balance" | "pretty" | "stable" | "nowrap";
  /** This Figure's resolved `captionJustify` - see FrameProps' own doc. */
  captionJustify?: "responsive" | "always";

  /** Resolved booleans/numbers - already past Figure's own explicit-intent-vs-default resolution (design.md §20), never `undefined`. */
  lightbox: boolean;
  zoomable: boolean;
  maxZoom: number;
};

/**
 * A durable, upgrade-order-independent record of each Figure custom
 * element's latest descriptor, keyed by the element itself - the fix for
 * a real race in the original event-only design: `useFigureChildren.ts`
 * used to learn a child's descriptor ONLY by observing
 * `met-figure-state-change` fire after its own listener was already
 * attached. Since Figure/FigureGrid are independently lazy-loaded custom
 * elements, a child upgrading (and dispatching its initial state) before
 * its parent FigureGrid has even connected - a fully legitimate, common
 * ordering, not an edge case - meant the parent would permanently know
 * about the child element but never learn its descriptor, having missed
 * the one event that would have delivered it.
 *
 * Figure.tsx writes here (see `setFigureDescriptor` below) synchronously,
 * as part of the same effect that dispatches the event - BEFORE
 * dispatch, so this is already populated by the time any listener (should
 * one exist yet) even runs. A late-attaching FigureGrid then simply reads
 * this directly (`getFigureDescriptor`) the moment it discovers an
 * existing child, with no dependency on having "caught" any particular
 * event - the event's only remaining job is telling an already-listening
 * parent "re-read now, something changed," not carrying the payload
 * itself.
 *
 * A `WeakMap` specifically so a Figure element that's genuinely gone
 * (removed from the DOM, garbage collected) doesn't leak its last
 * descriptor forever - this is a cache of "whatever this element most
 * recently reported," not a registry anything needs to enumerate.
 */
const descriptorsByElement = new WeakMap<HTMLElement, FigureDescriptor>();

/** Records `element`'s latest resolved descriptor - called by Figure.tsx immediately before dispatching `met-figure-state-change`, so this is always at least as current as the most recent event any listener could have observed. */
export function setFigureDescriptor(
  element: HTMLElement,
  descriptor: FigureDescriptor,
): void {
  descriptorsByElement.set(element, descriptor);
}

/** The latest descriptor `element` has reported, if any - `undefined` before a Figure custom element has rendered for the first time at all (not yet upgraded, or not a Figure). See `descriptorsByElement`'s own comment for why this is safe to read regardless of upgrade order. */
export function getFigureDescriptor(
  element: HTMLElement,
): FigureDescriptor | undefined {
  return descriptorsByElement.get(element);
}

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
