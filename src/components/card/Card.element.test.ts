import { waitFor } from "@testing-library/react";
import { act } from "react";
import { afterEach, describe, expect, it, onTestFinished, vi } from "vitest";
import {
  __resetRuntimeConfigForTests,
  loadRuntimeConfig,
} from "../../shared/runtimeConfigStore";
import "./Card.element";

function mockConfig(overrides: Record<string, unknown>) {
  vi.stubGlobal(
    "fetch",
    vi.fn().mockResolvedValue({
      ok: true,
      status: 200,
      statusText: "OK",
      json: () => Promise.resolve({ components: { card: overrides } }),
    }),
  );
  return loadRuntimeConfig("/config.json");
}

function runQueuedWorkInAct() {
  const queue = globalThis.queueMicrotask.bind(globalThis);
  vi.stubGlobal("queueMicrotask", (callback: VoidFunction) => {
    queue(() => act(callback));
  });
}

/**
 * `variant` drives a whole family of `:host([data-resolved-variant="..."])`
 * CSS preset rules (Card.css) - the actual attribute reflection only
 * happens through the property setter (custom-elements/defineMetElement.ts),
 * which a runtime-config auto-filled default never goes through (it's
 * injected straight into the React props object - see defineMetElement.ts's
 * own `#render()` comment). `data-resolved-variant` is written imperatively
 * from the ACTUAL resolved value every render, regardless of where it came
 * from, specifically so the CSS can stay in sync in every case below.
 */
describe("<met-card> resolved-variant precedence (authored / runtime / explicit)", () => {
  afterEach(() => {
    __resetRuntimeConfigForTests();
    vi.unstubAllGlobals();
  });

  it("reflects an authored variant attribute as data-resolved-variant", async () => {
    const el = document.createElement("met-card");
    await act(async () => {
      el.setAttribute("variant", "flush");

      document.body.appendChild(el);
    });
    await waitFor(() => {
      expect(el.getAttribute("data-resolved-variant")).toBe("flush");
    });
    await act(async () => {
      document.body.removeChild(el);
    });
  });

  it("defaults to the plain variant when nothing is authored and no runtime default exists", async () => {
    const el = document.createElement("met-card");
    await act(async () => {
      document.body.appendChild(el);
    });
    await waitFor(() => {
      expect(el.getAttribute("data-resolved-variant")).toBe("plain");
    });
    await act(async () => {
      document.body.removeChild(el);
    });
  });

  it("resolves a runtime-configured default variant even though the host's own `variant` ATTRIBUTE is never set for it", async () => {
    await mockConfig({ variant: "inset" });
    const el = document.createElement("met-card");
    await act(async () => {
      document.body.appendChild(el);
    });
    await waitFor(() => {
      expect(el.getAttribute("data-resolved-variant")).toBe("inset");
    });
    // The real bug this guards against: the plain attribute selector
    // Card.css used to rely on (`:host([variant="inset"])`) never matches
    // here, because the runtime default was injected straight into React
    // props, bypassing the property setter that reflects to the attribute.
    expect(el.getAttribute("variant")).toBeNull();
    await act(async () => {
      document.body.removeChild(el);
    });
  });

  it("an explicit authored variant always wins over a runtime-configured default", async () => {
    await mockConfig({ variant: "inset" });
    const el = document.createElement("met-card");
    await act(async () => {
      el.setAttribute("variant", "flush");

      document.body.appendChild(el);
    });
    await waitFor(() => {
      expect(el.getAttribute("data-resolved-variant")).toBe("flush");
    });
    await act(async () => {
      document.body.removeChild(el);
    });
  });
});

describe("<met-card> load-animation attribute validation", () => {
  it("never throws for a malformed load-animation value - falls back to no animation instead", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    onTestFinished(() => warn.mockRestore());

    const el = document.createElement("met-card");
    // HTML attributes are never runtime-validated against a contract's
    // own `values` list (see propCoercion.ts) - an out-of-range string
    // here used to reach `useEntranceAnimation` unchecked, where
    // `PRESETS[style]` is `undefined` for an unrecognized key and its
    // own `.initial`/`.final` access throws.
    await act(async () => {
      el.setAttribute("load-animation", "not-a-real-style");

      expect(() => document.body.appendChild(el)).not.toThrow();
    });
    await waitFor(() => {
      expect(el.shadowRoot?.querySelector(".met-card__header")).not.toBeNull();
    });
    await act(async () => {
      document.body.removeChild(el);
    });

    expect(warn.mock.calls).toEqual([
      [
        '<met-card>: load-animation="not-a-real-style" is not a recognized value (expected one of: none, fade, fade-up, fade-scale, zoom-in). The default is used instead.',
      ],
    ]);
  });
});

describe("<met-card> header-link accessible name", () => {
  it("does not wrap an empty header/media region in a focusable <a> when href is set but there is no image, title, or subtitle", async () => {
    const el = document.createElement("met-card");
    await act(async () => {
      el.setAttribute("href", "https://example.com/");

      document.body.appendChild(el);
    });
    await waitFor(() => {
      expect(el.shadowRoot?.querySelector(".met-card__header")).not.toBeNull();
    });
    // No accessible name possible here (no text, no image alt) - the
    // link must simply not exist rather than exist with none.
    expect(el.shadowRoot?.querySelector("a.met-card__header-link")).toBeNull();
    await act(async () => {
      document.body.removeChild(el);
    });
  });

  it("still renders the header-link anchor when there is a title to give it an accessible name", async () => {
    const el = document.createElement("met-card");
    await act(async () => {
      el.setAttribute("href", "https://example.com/");

      el.setAttribute("title", "A real title");

      document.body.appendChild(el);
    });
    await waitFor(() => {
      expect(
        el.shadowRoot?.querySelector("a.met-card__header-link"),
      ).not.toBeNull();
    });
    await act(async () => {
      document.body.removeChild(el);
    });
  });
});

describe("<met-card preset> precedence", () => {
  afterEach(() => {
    __resetRuntimeConfigForTests();
    vi.unstubAllGlobals();
    document.body.replaceChildren();
  });

  async function resolvedAppearance(setup: () => HTMLElement) {
    let el!: HTMLElement;
    runQueuedWorkInAct();
    await act(async () => {
      el = setup();
      await Promise.resolve();
    });
    const appearance = el.getAttribute("data-resolved-appearance");
    await act(async () => {
      (el.closest("met-card-grid") ?? el).remove();
      await Promise.resolve();
    });
    return appearance;
  }

  it("a preset beats a site-configured default for the axes it sets", async () => {
    await mockConfig({ appearance: "outlined" });
    expect(
      await resolvedAppearance(() => {
        const el = document.createElement("met-card");
        el.setAttribute("preset", "media");
        document.body.append(el);
        return el;
      }),
    ).toBe("flat");
  });

  it("a preset beats a grid's card-defaults value", async () => {
    await import("../card-grid/CardGrid.element");
    expect(
      await resolvedAppearance(() => {
        const grid = document.createElement("met-card-grid");
        grid.setAttribute("card-defaults", '{"appearance":"outlined"}');
        const el = document.createElement("met-card");
        el.setAttribute("preset", "project");
        grid.append(el);
        document.body.append(grid);
        return el;
      }),
    ).toBe("elevated");
  });

  it("an authored axis attribute beats the preset", async () => {
    expect(
      await resolvedAppearance(() => {
        const el = document.createElement("met-card");
        el.setAttribute("preset", "media");
        el.setAttribute("appearance", "outlined");
        document.body.append(el);
        return el;
      }),
    ).toBe("outlined");
  });

  it("without a preset the injected default still applies", async () => {
    await mockConfig({ appearance: "outlined" });
    expect(
      await resolvedAppearance(() => {
        const el = document.createElement("met-card");
        document.body.append(el);
        return el;
      }),
    ).toBe("outlined");
  });
});

describe("<met-card> media-width", () => {
  afterEach(() => {
    document.body.replaceChildren();
    vi.unstubAllGlobals();
  });

  it("keeps an author's own inline --met-card-media-width", async () => {
    const el = document.createElement("met-card");
    el.style.setProperty("--met-card-media-width", "30%");
    el.setAttribute("media-position", "start");
    runQueuedWorkInAct();
    await act(async () => {
      document.body.append(el);
      await Promise.resolve();
    });
    expect(el.getAttribute("data-resolved-variant")).toBe("plain");
    expect(el.style.getPropertyValue("--met-card-media-width")).toBe("30%");
  });

  it("writes and removes the width it was given", async () => {
    const el = document.createElement("met-card");
    el.setAttribute("media-width", "40%");
    runQueuedWorkInAct();
    await act(async () => {
      document.body.append(el);
      await Promise.resolve();
    });
    expect(el.style.getPropertyValue("--met-card-media-width")).toBe("40%");
    await act(async () => {
      el.removeAttribute("media-width");
    });
    await waitFor(() => {
      expect(el.style.getPropertyValue("--met-card-media-width")).toBe("");
    });
  });
});
