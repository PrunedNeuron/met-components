/**
 * Private, implementation-internal coordination signals between
 * `<met-card-grid>` and its direct `<met-card>` children - never public
 * authoring-facing events. Two distinct event names for two distinct
 * directions, so neither side has to guess what a payload means from
 * context (see the approved plan's "Distinct private coordination
 * events" section for why a single overloaded event name was rejected).
 */

/**
 * Card -> CardGrid. Dispatched (bubbling) by a `<met-card>` whenever its
 * own structural shape changes in a way the grid must react to: its own
 * section count, or whether it has media. CardGrid listens for this on
 * itself and recomputes the grid-wide `maxSectionCount`/media-track state
 * from every currently tracked direct card.
 */
export const CARD_STRUCTURE_CHANGE_EVENT = "met-card-structure-change";

export type CardStructureChangeDetail = {
  sectionCount: number;
  hasMedia: boolean;
};

/**
 * CardGrid -> Cards. Dispatched (bubbling, on the grid itself) after the
 * grid's sort/sync engine settles final direct-card DOM order and/or its
 * structural recompute (row span, media-track presence) changes. Each
 * `<met-card>` listens for this on its own parent grid (found once at
 * connect time) and, on receipt, recomputes its current index fresh from
 * live DOM (never cached across a reorder) to derive its stagger delay,
 * and applies the broadcast row-span/media-track state to its own
 * rendering.
 */
export const CARD_GRID_ORDER_CHANGE_EVENT = "met-card-grid-order-change";

export type CardGridOrderChangeDetail = {
  /** Total subgrid row-track span every direct card should use uniformly. */
  rowSpan: number;
  /** Whether every direct card should reserve the (possibly empty) media track. */
  hasMedia: boolean;
};

/** Mirrors FigureGrid's own stagger-cap constants (see FigureGrid.tsx). */
export const MAX_STAGGERED_ITEMS = 8;
export const STAGGER_STEP_SECONDS = 0.06;

export function computeStaggerDelay(index: number): number {
  return Math.min(index, MAX_STAGGERED_ITEMS) * STAGGER_STEP_SECONDS;
}
