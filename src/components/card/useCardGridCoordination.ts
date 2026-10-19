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
 * `<met-card-grid>`. Deliberately re-derived from the live DOM on every
 * render (not cached once in a mount-only effect) and used as the
 * effect's own dependency: `defineMetElement.ts`'s move-safety mechanism
 * (`connectedMoveCallback`/the deferred-disconnect fallback) can now
 * genuinely reparent an already-upgraded `<met-card>` without tearing
 * its React tree down at all, so a mount-only lookup would permanently
 * keep listening on a now-stale former ancestor after such a move rather
 * than rebinding to the new one - see defineMetElement.ts's own comment
 * on why both its move paths always re-render, which is exactly what
 * lets this recomputed value change and re-trigger this effect. On
 * receipt (and once at mount/rebind), recomputes this card's own current
 * index fresh from live DOM order - never cached across a reorder - to
 * derive its stagger delay, matching FigureGrid's own
 * `index * STAGGER_STEP_SECONDS` pattern but adapted to
 * physically-reordered light DOM rather than a React-rendered list.
 */
function sameCoordination(
  a: CardGridCoordination,
  b: CardGridCoordination,
): boolean {
  return (
    a.rowSpan === b.rowSpan &&
    a.hasMedia === b.hasMedia &&
    a.staggerDelay === b.staggerDelay
  );
}

export function useCardGridCoordination(
  host: HTMLElement | undefined,
): CardGridCoordination {
  const [state, setState] = useState<CardGridCoordination>({
    rowSpan: undefined,
    hasMedia: undefined,
    staggerDelay: 0,
  });

  // Direct-parent check, not `host?.closest("met-card-grid")` - a Card
  // nested more deeply (e.g. inside a CardSection's own flow content,
  // which explicitly admits nested met-components) would otherwise bind
  // to a distant ANCESTOR grid it isn't actually a direct item of - that
  // grid's own `#directCards()` (CardGrid.element.ts) never counts it
  // for structural aggregation at all, so it has no business receiving
  // that grid's rowSpan/hasMedia broadcast (which would misapply the
  // outer grid's own media-track reservation, for one, to a card the
  // outer grid doesn't know exists).
  const gridEl =
    host?.parentElement?.tagName.toLowerCase() === "met-card-grid"
      ? host.parentElement
      : null;

  useLayoutEffect(() => {
    // Keeps the previous state when nothing changed: every card hears
    // every broadcast, and a new object would re-render each of them.
    const update = (next: CardGridCoordination) =>
      setState((prev) => (sameCoordination(prev, next) ? prev : next));
    if (!host || !gridEl) {
      update({ rowSpan: undefined, hasMedia: undefined, staggerDelay: 0 });
      return;
    }
    const grid = gridEl;

    function computeIndex(): number {
      const cards = Array.from(grid.children).filter(
        (el) => el.tagName.toLowerCase() === "met-card",
      );
      return cards.indexOf(host as Element);
    }

    function onOrderChange(e: Event) {
      const detail = (e as CustomEvent<CardGridOrderChangeDetail>).detail;
      update({
        rowSpan: detail?.rowSpan,
        hasMedia: detail?.hasMedia,
        staggerDelay: computeStaggerDelay(Math.max(0, computeIndex())),
      });
    }

    grid.addEventListener(CARD_GRID_ORDER_CHANGE_EVENT, onOrderChange);
    // Read the grid's CURRENT rowSpan/hasMedia synchronously right here,
    // rather than only ever waiting for its next async broadcast to land.
    // `useCardSections.ts`'s own structure-change dispatch (what normally
    // prompts that broadcast) only fires on this CARD's own mount or when
    // its own section count/`image` attribute changes - never merely
    // because THIS effect re-ran after a cross-grid move (this card's own
    // React tree, and thus that other hook's mount-time state, survives a
    // move unchanged - see defineMetElement.ts's move-safety mechanism).
    // Without this, a card moved into an already-settled grid could keep
    // its PREVIOUS grid's stale rowSpan/hasMedia indefinitely, until some
    // unrelated later mutation happened to trigger a fresh broadcast here.
    const gridWithSnapshot = grid as HTMLElement & {
      getStructuralAggregate?: () => {
        rowSpan: number;
        hasMedia: boolean;
      };
    };
    const snapshot = gridWithSnapshot.getStructuralAggregate?.();
    setState((prev) => {
      const next = {
        rowSpan: snapshot?.rowSpan ?? prev.rowSpan,
        hasMedia: snapshot?.hasMedia ?? prev.hasMedia,
        staggerDelay: computeStaggerDelay(Math.max(0, computeIndex())),
      };
      return sameCoordination(prev, next) ? prev : next;
    });

    return () => {
      grid.removeEventListener(CARD_GRID_ORDER_CHANGE_EVENT, onOrderChange);
    };
  }, [host, gridEl]);

  return state;
}
