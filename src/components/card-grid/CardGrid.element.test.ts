import { waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import "../card/Card.element";
import {
  __resetRuntimeConfigForTests,
  loadRuntimeConfig,
} from "../../shared/runtimeConfigStore";
import "./CardGrid.element";

function mockConfig(component: string, overrides: Record<string, unknown>) {
  vi.stubGlobal(
    "fetch",
    vi.fn().mockResolvedValue({
      ok: true,
      status: 200,
      statusText: "OK",
      json: () => Promise.resolve({ components: { [component]: overrides } }),
    }),
  );
  return loadRuntimeConfig("/config.json");
}

function sleep(ms = 20): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

/** Records every order-change broadcast; returns the latest `hasMedia` seen. */
function recordHasMedia(grid: Element): () => boolean | undefined {
  let seen: boolean | undefined;
  grid.addEventListener("met-card-grid-order-change", (e) => {
    seen = (e as CustomEvent<{ hasMedia: boolean }>).detail?.hasMedia;
  });
  return () => seen;
}

describe("<met-card-grid> mediaTrack reactivity", () => {
  afterEach(() => {
    __resetRuntimeConfigForTests();
    vi.unstubAllGlobals();
  });

  it("recomputes structure (broadcasting a real hasMedia value) when the media-track attribute changes explicitly", async () => {
    const grid = document.createElement("met-card-grid");
    const hasMedia = recordHasMedia(grid);
    const card = document.createElement("met-card");
    grid.appendChild(card);
    document.body.appendChild(grid);
    await sleep();

    expect(hasMedia()).toBe(false);

    grid.setAttribute("media-track", "always");
    await sleep();

    expect(hasMedia()).toBe(true);

    document.body.removeChild(grid);
  });

  it("honors a runtime-configured mediaTrack default (resolved, not the raw prop store) when recomputing structure", async () => {
    await mockConfig("card-grid", { mediaTrack: "always" });

    const grid = document.createElement("met-card-grid");
    const hasMedia = recordHasMedia(grid);
    const card = document.createElement("met-card");
    grid.appendChild(card);
    document.body.appendChild(grid);
    await sleep();

    // No `media-track` attribute authored at all, no card with an image -
    // only the runtime default says "always" - #recomputeStructure must
    // still read that via #resolvedProps(), not the raw, unresolved prop.
    expect(hasMedia()).toBe(true);

    document.body.removeChild(grid);
  });

  it("recomputes structure when runtime config loads/changes after the grid already connected", async () => {
    const grid = document.createElement("met-card-grid");
    const hasMedia = recordHasMedia(grid);
    const card = document.createElement("met-card");
    grid.appendChild(card);
    document.body.appendChild(grid);
    await sleep();
    expect(hasMedia()).toBe(false);

    await mockConfig("card-grid", { mediaTrack: "always" });
    await sleep();

    expect(hasMedia()).toBe(true);

    document.body.removeChild(grid);
  });
});

describe("<met-card-grid> cardDefaults revert on card removal", () => {
  afterEach(() => {
    __resetRuntimeConfigForTests();
    vi.unstubAllGlobals();
  });

  it("reverts a grid-injected value once its card is no longer a direct child", async () => {
    const grid = document.createElement("met-card-grid");
    grid.setAttribute("card-defaults", JSON.stringify({ variant: "flush" }));
    const card = document.createElement("met-card");
    grid.appendChild(card);
    document.body.appendChild(grid);
    await sleep();

    expect(card.getAttribute("variant")).toBe("flush");

    grid.removeChild(card);
    document.body.appendChild(card);
    await sleep();

    // The grid no longer owns this card - its injected value must be
    // reverted, not left stranded on an element that left the grid.
    expect(card.getAttribute("variant")).toBeNull();

    document.body.removeChild(card);
  });

  it("never reverts a value the card set explicitly itself, even after leaving the grid", async () => {
    const grid = document.createElement("met-card-grid");
    grid.setAttribute("card-defaults", JSON.stringify({ variant: "flush" }));
    const card = document.createElement("met-card");
    card.setAttribute("variant", "inset");
    grid.appendChild(card);
    document.body.appendChild(grid);
    await sleep();

    expect(card.getAttribute("variant")).toBe("inset");

    grid.removeChild(card);
    document.body.appendChild(card);
    await sleep();

    expect(card.getAttribute("variant")).toBe("inset");

    document.body.removeChild(card);
  });

  it("reapplies cardDefaults immediately when a card's own explicit override is removed, not only on the next unrelated grid mutation", async () => {
    const grid = document.createElement("met-card-grid");
    grid.setAttribute("card-defaults", JSON.stringify({ variant: "flush" }));
    const card = document.createElement("met-card");
    card.setAttribute("variant", "inset");
    grid.appendChild(card);
    document.body.appendChild(grid);
    await sleep();

    // The card's own explicit "inset" wins over the grid's "flush" default.
    expect(card.getAttribute("variant")).toBe("inset");

    card.removeAttribute("variant");
    await sleep();

    // Removing the override must let the still-active cardDefaults value
    // apply right away - not stay stuck on Card's own runtime/built-in
    // default until some unrelated grid-level mutation happens to call
    // #sync() again.
    expect(card.getAttribute("variant")).toBe("flush");

    document.body.removeChild(grid);
  });

  it("releases still-injected defaults when the grid itself disconnects, not only when a card individually leaves a still-connected grid", async () => {
    const grid = document.createElement("met-card-grid");
    grid.setAttribute("card-defaults", JSON.stringify({ variant: "flush" }));
    const card = document.createElement("met-card");
    grid.appendChild(card);
    document.body.appendChild(grid);
    await sleep();

    expect(card.getAttribute("variant")).toBe("flush");

    // Disconnect the GRID itself first (not the card) - its own
    // MutationObservers are torn down, so #applyCardDefaults() can never
    // run for it again.
    document.body.removeChild(grid);
    await sleep();

    // The card, still holding the grid's injected attribute, is now
    // moved on its own into a brand-new grid with no cardDefaults at
    // all. If the stale attribute survived the old grid's disconnect,
    // the new grid would wrongly treat it as authored and never clear it.
    const newGrid = document.createElement("met-card-grid");
    newGrid.appendChild(card);
    document.body.appendChild(newGrid);
    await sleep();

    expect(card.getAttribute("variant")).toBeNull();

    document.body.removeChild(newGrid);
  });
});

describe("<met-card-grid> cross-grid move rebinds rowSpan/hasMedia immediately", () => {
  it("a card moved into an already-settled grid renders that grid's CURRENT media-track state, not the previous grid's stale one", async () => {
    const gridA = document.createElement("met-card-grid");
    document.body.appendChild(gridA);
    await sleep();

    const gridB = document.createElement("met-card-grid");
    // Grid B already has a card with an image before the move - its
    // settled hasMedia aggregate (true) is deliberately different from
    // grid A's (false - grid A never had any card with an image).
    const existing = document.createElement("met-card");
    existing.setAttribute("image", "x.png");
    gridB.appendChild(existing);
    document.body.appendChild(gridB);
    await sleep();

    // This card has no image of its own - whether it renders a (reserved,
    // empty) media track depends entirely on its parent grid's broadcast
    // hasMedia aggregate, not on anything of its own.
    const card = document.createElement("met-card");
    gridA.appendChild(card);
    await sleep();
    expect(card.shadowRoot?.querySelector(".met-card__media")).toBeNull();

    // The actual move: gridA -> gridB, an already-connected, already-
    // settled grid. Nothing about the CARD's own structure changes here
    // (no section/image mutation), so useCardSections.ts's own mount-time
    // structure-change dispatch never re-fires for it - only
    // `getStructuralAggregate()` (read synchronously right after
    // useCardGridCoordination's effect rebinds to gridB) can supply the
    // correct, current hasMedia value without waiting on some later,
    // unrelated mutation to trigger a fresh broadcast.
    gridB.appendChild(card);
    await sleep();

    expect(card.shadowRoot?.querySelector(".met-card__media")).not.toBeNull();

    document.body.removeChild(gridA);
    document.body.removeChild(gridB);
  });
});

describe("<met-card-grid> sort=none preserves live authored order", () => {
  it("keeps a card inserted before existing children exactly where it was inserted, instead of rewriting the DOM back to the original observation order", async () => {
    const grid = document.createElement("met-card-grid");
    grid.setAttribute("sort", "none");
    const a = document.createElement("met-card");
    a.id = "a";
    const b = document.createElement("met-card");
    b.id = "b";
    grid.append(a, b);
    document.body.appendChild(grid);
    await sleep();

    expect(Array.from(grid.children).map((c) => c.id)).toEqual(["a", "b"]);

    const c = document.createElement("met-card");
    c.id = "c";
    grid.insertBefore(c, a);
    await sleep();

    // sort="none" promises authored order is retained - the live DOM
    // order the author just created (C, A, B) IS that authored order,
    // and must not be silently undone back to A, B, C on the next sync.
    expect(Array.from(grid.children).map((c) => c.id)).toEqual(["c", "a", "b"]);

    document.body.removeChild(grid);
  });
});

describe("<met-card-grid> synchronization cost", () => {
  afterEach(() => {
    document.body.replaceChildren();
    vi.restoreAllMocks();
  });

  function sortedGrid(priorities: number[]) {
    const grid = document.createElement("met-card-grid");
    grid.setAttribute("sort", "desc");
    grid.setAttribute("sort-by", "priority");
    grid.setAttribute("sort-type", "number");
    const cards = priorities.map((p, i) => {
      const card = document.createElement("met-card");
      card.id = `c${i}`;
      card.setAttribute("data-priority", String(p));
      return card;
    });
    grid.append(...cards);
    return { grid, cards };
  }
  const order = (grid: Element) =>
    Array.from(grid.querySelectorAll(":scope > met-card")).map((c) => c.id);

  it("moves only the cards whose position changed when one sort key changes", async () => {
    const { grid, cards } = sortedGrid([5, 4, 3, 2, 1, 0]);
    document.body.appendChild(grid);
    await sleep();
    expect(order(grid)).toEqual(["c0", "c1", "c2", "c3", "c4", "c5"]);

    const insert = vi.spyOn(grid, "insertBefore");
    cards[5]?.setAttribute("data-priority", "9");
    await sleep();
    expect(order(grid)).toEqual(["c5", "c0", "c1", "c2", "c3", "c4"]);
    expect(insert).toHaveBeenCalledTimes(1);
  });

  it("observes each card's sort key once, not again on every sync", async () => {
    const observe = vi.spyOn(MutationObserver.prototype, "observe");
    const sortKeyObserves = () =>
      observe.mock.calls.filter(([, options]) =>
        options?.attributeFilter?.includes("data-priority"),
      ).length;
    const { grid, cards } = sortedGrid([3, 2, 1]);
    document.body.appendChild(grid);
    await sleep();
    expect(sortKeyObserves()).toBe(3);

    // A sort-key change, an unrelated child change and a layout change.
    cards[0]?.setAttribute("data-priority", "0");
    await sleep();
    grid.appendChild(document.createElement("span"));
    grid.setAttribute("gap", "8");
    await sleep();
    expect(sortKeyObserves()).toBe(3);

    // Only a new card is observed.
    const extra = document.createElement("met-card");
    extra.setAttribute("data-priority", "7");
    grid.appendChild(extra);
    await sleep();
    expect(sortKeyObserves()).toBe(4);
    expect(order(grid)[0]).toBe("");
  });

  it("broadcasts once per change and never repeats an unchanged state", async () => {
    const { grid, cards } = sortedGrid([3, 2, 1]);
    const events: string[][] = [];
    grid.addEventListener("met-card-grid-order-change", () =>
      events.push(order(grid)),
    );
    document.body.appendChild(grid);
    await sleep();
    expect(events).toEqual([["c0", "c1", "c2"]]);

    // Unrelated child-list and structure-change notifications.
    grid.appendChild(document.createElement("span"));
    grid.dispatchEvent(new Event("met-card-structure-change"));
    await sleep();
    expect(events).toHaveLength(1);

    // A real reorder broadcasts exactly once, with the final order.
    cards[2]?.setAttribute("data-priority", "9");
    await sleep();
    expect(events).toEqual([
      ["c0", "c1", "c2"],
      ["c2", "c0", "c1"],
    ]);
  });

  it("writes no inline style when nothing changed", async () => {
    const { grid, cards } = sortedGrid([2, 1]);
    grid.setAttribute("gap", "12");
    document.body.appendChild(grid);

    // Wait for both children to finish their legitimate first render before
    // measuring *all* style writes. A fixed 20ms sleep alone can race with
    // React's layout effects when the CI worker is busy.
    await waitFor(() => {
      expect(grid.style.getPropertyValue("--met-card-grid-row-gap-attr")).toBe(
        "12px",
      );
      for (const card of cards) {
        expect(card.style.getPropertyValue("--met-card-row-span")).toBe("1");
        expect(card.style.getPropertyValue("--met-card-header-link-span")).toBe(
          "1",
        );
      }
    });
    await sleep();
    const setProperty = vi.spyOn(CSSStyleDeclaration.prototype, "setProperty");
    grid.setAttribute("gap", "12.0");
    grid.appendChild(document.createElement("span"));
    await sleep();
    expect(setProperty).not.toHaveBeenCalled();
    expect(grid.style.getPropertyValue("--met-card-grid-row-gap-attr")).toBe(
      "12px",
    );
  });
});
