import { cardContract } from "../../contracts/card.contract";

/**
 * Column spans for `<met-card span>` and the editorial first card, clamped
 * to the number of columns the grid really has.
 *
 * A CSS `span 3` in a grid that only fits two columns adds an implicit
 * third column and overflows. Container queries cannot know the column
 * count (it depends on `min-card-width`, `columns` and the gaps), so the
 * grid measures it: one ResizeObserver on the grid itself, attached only
 * while some card wants more than one column, re-measuring only when the
 * grid's width changes. Each spanning card gets `--met-card-span`, which
 * `inc/card-grid.css` turns into `grid-column: span <n>`. ResizeObserver
 * delivers before paint, so the clamped span is the first one drawn.
 */

const SPAN_ATTR = cardContract.props.span.attribute;
const SPAN_VAR = "--met-card-span";
const MEASURING_ATTR = "data-measuring";
const MAX_SPAN = cardContract.props.span.max;

/** The span a card asks for before clamping (1 when it does not span). */
export function requestedSpan(
  card: HTMLElement,
  index: number,
  layout: unknown,
): number {
  if (layout === "list") return 1;
  const raw = card.getAttribute(SPAN_ATTR);
  if (raw === null) return layout === "editorial" && index === 0 ? 2 : 1;
  const n = Number.parseInt(raw, 10);
  return Number.isFinite(n) ? Math.min(Math.max(n, 1), MAX_SPAN) : 1;
}

/** How many columns a resolved `grid-template-columns` value lists. */
export function countTracks(resolved: string): number {
  // Line names (`[a]`) are not tracks; a non-grid box reports `none`.
  const tracks = resolved
    .replace(/\[[^\]]*\]/g, " ")
    .trim()
    .split(/\s+/)
    .filter((t) => t !== "" && t !== "none");
  return Math.max(tracks.length, 1);
}

export class CardSpanClamp {
  readonly #host: HTMLElement;
  #observer: ResizeObserver | null = null;
  #width = -1;
  #cards: HTMLElement[] = [];
  #layout: unknown;
  /** Cards this grid wrote a span on, so it can take them back. */
  #written = new Set<HTMLElement>();

  constructor(host: HTMLElement) {
    this.#host = host;
  }

  /** Re-reads which cards span; call after any card or layout change. */
  update(cards: HTMLElement[], layout: unknown): void {
    this.#cards = cards;
    this.#layout = layout;
    const spans = cards.some((card, i) => requestedSpan(card, i, layout) > 1);
    if (!spans) {
      this.disconnect();
      return;
    }
    if (typeof ResizeObserver === "undefined") return;
    if (!this.#observer) {
      this.#observer = new ResizeObserver((entries) => {
        const width = entries[entries.length - 1]?.contentRect.width ?? 0;
        if (width === this.#width) return;
        this.#width = width;
        this.#apply();
      });
      this.#observer.observe(this.#host);
      return; // the first observation applies
    }
    this.#apply();
  }

  disconnect(): void {
    this.#observer?.disconnect();
    this.#observer = null;
    this.#width = -1;
    for (const card of this.#written) card.style.removeProperty(SPAN_VAR);
    this.#written.clear();
  }

  #apply(): void {
    // A hidden grid (a closed tab) has no columns to count; keep the
    // last spans until it is shown and observed again.
    if (this.#width <= 0) return;
    const columns = this.#columnCount();
    const keep = new Set<HTMLElement>();
    this.#cards.forEach((card, i) => {
      const want = requestedSpan(card, i, this.#layout);
      if (want <= 1) return;
      const value = String(Math.min(want, columns));
      if (card.style.getPropertyValue(SPAN_VAR) !== value) {
        card.style.setProperty(SPAN_VAR, value);
      }
      keep.add(card);
    });
    for (const card of this.#written) {
      if (!keep.has(card)) card.style.removeProperty(SPAN_VAR);
    }
    this.#written = keep;
  }

  /**
   * The grid's explicit column count. Spans are switched off while
   * reading: a span left over from a wider width would otherwise show up
   * as an implicit column in the resolved track list.
   */
  #columnCount(): number {
    this.#host.setAttribute(MEASURING_ATTR, "");
    const resolved = getComputedStyle(this.#host).gridTemplateColumns;
    this.#host.removeAttribute(MEASURING_ATTR);
    return countTracks(resolved);
  }
}
