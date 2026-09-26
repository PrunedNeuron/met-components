import { useLayoutEffect, useState } from "react";
import {
  CARD_GRID_ORDER_CHANGE_EVENT,
  type CardGridOrderChangeDetail,
  computeStaggerDelay,
} from "../../shared/cardGridEvents";

export type CardGridCoordination = {
  /** Total subgrid row-track span this card should use - broadcast by the parent grid, or the card's own section count + header (+ media) when standalone. */
  rowSpan: number | undefined;
  /** Whether this card should reserve the (possibly empty) media track - broadcast by the parent grid, or this card's own media presence when standalone. */
  hasMedia: boolean | undefined;
  /** Entrance-animation stagger delay, in seconds - 0 for a standalone card with no `<met-card-grid>` ancestor. */
  staggerDelay: number;
};

/**
 * Listens for `CARD_GRID_ORDER_CHANGE_EVENT` on the nearest ancestor
 * `<met-card-grid>` (found once, since a card's grid ancestor never
 * changes without the card itself being torn down and reconnected under
 * a different parent - a real DOM operation, not something to guard
 * against reactively here). On receipt (and once at mount), recomputes
 * this card's own current index fresh from live DOM order - never
 * cached across a reorder - to derive its stagger delay, matching
 * FigureGrid's own `index * STAGGER_STEP_SECONDS` pattern but adapted to
 * physically-reordered light DOM rather than a React-rendered list.
 */
export function useCardGridCoordination(
  host: HTMLElement | undefined,
): CardGridCoordination {
  const [state, setState] = useState<CardGridCoordination>({
    rowSpan: undefined,
    hasMedia: undefined,
    staggerDelay: 0,
  });

  useLayoutEffect(() => {
    if (!host) return;
    const grid = host.closest("met-card-grid");
    if (!grid) {
      setState({ rowSpan: undefined, hasMedia: undefined, staggerDelay: 0 });
      return;
    }
    const gridEl = grid;

    function computeIndex(): number {
      const cards = Array.from(gridEl.children).filter(
        (el) => el.tagName.toLowerCase() === "met-card",
      );
      return cards.indexOf(host as Element);
    }

    function onOrderChange(e: Event) {
      const detail = (e as CustomEvent<CardGridOrderChangeDetail>).detail;
      setState({
        rowSpan: detail?.rowSpan,
        hasMedia: detail?.hasMedia,
        staggerDelay: computeStaggerDelay(Math.max(0, computeIndex())),
      });
    }

    gridEl.addEventListener(CARD_GRID_ORDER_CHANGE_EVENT, onOrderChange);
    // Initial state before the grid's own first broadcast lands - the
    // grid recomputes and re-broadcasts synchronously in response to
    // this card's own structure-change dispatch (see useCardSections.ts),
    // so this only matters for the brief window before that round-trip
    // completes.
    setState((prev) => ({
      ...prev,
      staggerDelay: computeStaggerDelay(Math.max(0, computeIndex())),
    }));

    return () => {
      gridEl.removeEventListener(CARD_GRID_ORDER_CHANGE_EVENT, onOrderChange);
    };
  }, [host]);

  return state;
}
