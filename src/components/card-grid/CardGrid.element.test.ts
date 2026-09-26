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
});
