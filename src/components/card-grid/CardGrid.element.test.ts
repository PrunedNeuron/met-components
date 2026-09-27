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

function broadcastHasMedia(grid: Element): boolean | undefined {
  let seen: boolean | undefined;
  const handler = (e: Event) => {
    seen = (e as CustomEvent<{ hasMedia: boolean }>).detail?.hasMedia;
  };
  grid.addEventListener("met-card-grid-order-change", handler);
  grid.dispatchEvent(new Event("met-card-structure-change", { bubbles: true }));
  grid.removeEventListener("met-card-grid-order-change", handler);
  return seen;
}

describe("<met-card-grid> mediaTrack reactivity", () => {
  afterEach(() => {
    __resetRuntimeConfigForTests();
    vi.unstubAllGlobals();
  });

  it("recomputes structure (broadcasting a real hasMedia value) when the media-track attribute changes explicitly", async () => {
    const grid = document.createElement("met-card-grid");
    const card = document.createElement("met-card");
    grid.appendChild(card);
    document.body.appendChild(grid);
    await sleep();

    expect(broadcastHasMedia(grid)).toBe(false);

    grid.setAttribute("media-track", "always");
    await sleep();

    expect(broadcastHasMedia(grid)).toBe(true);

    document.body.removeChild(grid);
  });

  it("honors a runtime-configured mediaTrack default (resolved, not the raw prop store) when recomputing structure", async () => {
    await mockConfig("card-grid", { mediaTrack: "always" });

    const grid = document.createElement("met-card-grid");
    const card = document.createElement("met-card");
    grid.appendChild(card);
    document.body.appendChild(grid);
    await sleep();

    // No `media-track` attribute authored at all, no card with an image -
    // only the runtime default says "always" - #recomputeStructure must
    // still read that via #resolvedProps(), not the raw, unresolved prop.
    expect(broadcastHasMedia(grid)).toBe(true);

    document.body.removeChild(grid);
  });

  it("recomputes structure when runtime config loads/changes after the grid already connected", async () => {
    const grid = document.createElement("met-card-grid");
    const card = document.createElement("met-card");
    grid.appendChild(card);
    document.body.appendChild(grid);
    await sleep();
    expect(broadcastHasMedia(grid)).toBe(false);

    await mockConfig("card-grid", { mediaTrack: "always" });
    await sleep();

    expect(broadcastHasMedia(grid)).toBe(true);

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
