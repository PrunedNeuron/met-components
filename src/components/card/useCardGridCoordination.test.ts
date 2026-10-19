import { act, renderHook } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { CARD_GRID_ORDER_CHANGE_EVENT } from "../../shared/cardGridEvents";
import { useCardGridCoordination } from "./useCardGridCoordination";

afterEach(() => document.body.replaceChildren());

describe("useCardGridCoordination", () => {
  it("keeps its state object when a broadcast changes nothing for this card", () => {
    const grid = document.createElement("met-card-grid");
    const card = document.createElement("met-card");
    grid.append(card);
    document.body.append(grid);
    const { result } = renderHook(() => useCardGridCoordination(card));
    const broadcast = (rowSpan: number) =>
      act(() => {
        grid.dispatchEvent(
          new CustomEvent(CARD_GRID_ORDER_CHANGE_EVENT, {
            detail: { rowSpan, hasMedia: false },
          }),
        );
      });

    broadcast(3);
    const first = result.current;
    expect(first.rowSpan).toBe(3);
    broadcast(3);
    expect(result.current).toBe(first);
    broadcast(4);
    expect(result.current.rowSpan).toBe(4);
  });
});
