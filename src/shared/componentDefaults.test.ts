import { renderHook, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { getFigureDefaults, getFigureGridDefaults } from "./componentDefaults";

describe("getFigureDefaults / getFigureGridDefaults - the built-in baseline", () => {
  it("Figure defaults to the documented 'complete experience out of the box' baseline", () => {
    const defaults = getFigureDefaults();
    expect(defaults.fit).toBe("responsive");
    expect(defaults.captionAlign).toBe("left");
    expect(defaults.loadAnimation).toBe("fade-up");
    expect(defaults.lightbox).toBe(true);
    expect(defaults.zoomable).toBe(true);
    expect(defaults.maxZoom).toBe(4);
    expect(defaults.captionStyle).toBe("default");
    expect(defaults.captionMinWidth).toBe(320);
  });

  it("FigureGrid inherits the same frame baseline plus its own layout/columns/fit", () => {
    const defaults = getFigureGridDefaults();
    expect(defaults.lightbox).toBe(true);
    expect(defaults.zoomable).toBe(true);
    expect(defaults.layout).toBe("grid");
    expect(defaults.columns).toBe(6);
    expect(defaults.fit).toBe("responsive");
  });
});

describe("runtime config.yaml overrides the baseline", () => {
  const originalFetch = globalThis.fetch;

  afterEach(() => {
    globalThis.fetch = originalFetch;
    vi.resetModules();
  });

  it("a fetched frame.lightbox=false override is reflected by getFigureDefaults after it resolves", async () => {
    globalThis.fetch = vi.fn().mockResolvedValue({
      ok: true,
      text: () => Promise.resolve("frame:\n  lightbox: false\n"),
    }) as unknown as typeof fetch;

    const runtimeConfig = await import("./runtimeConfig");
    const componentDefaults = await import("./componentDefaults");

    expect(componentDefaults.getFigureDefaults().lightbox).toBe(true);
    runtimeConfig.loadRuntimeConfig();

    await vi.waitFor(() => {
      expect(componentDefaults.getFigureDefaults().lightbox).toBe(false);
    });
    // Every other default is untouched by a partial override.
    expect(componentDefaults.getFigureDefaults().zoomable).toBe(true);
  });

  it("a fetched figure-grid.columns override is reflected by getFigureGridDefaults, without affecting getFigureDefaults", async () => {
    globalThis.fetch = vi.fn().mockResolvedValue({
      ok: true,
      text: () => Promise.resolve("figure-grid:\n  columns: 3\n"),
    }) as unknown as typeof fetch;

    const runtimeConfig = await import("./runtimeConfig");
    const componentDefaults = await import("./componentDefaults");
    runtimeConfig.loadRuntimeConfig();

    await vi.waitFor(() => {
      expect(componentDefaults.getFigureGridDefaults().columns).toBe(3);
    });
    expect(componentDefaults.getFigureDefaults().fit).toBe("responsive");
  });

  it("useFigureDefaults re-renders an already-mounted consumer once a runtime override arrives after mount", async () => {
    globalThis.fetch = vi.fn().mockResolvedValue({
      ok: true,
      text: () => Promise.resolve("frame:\n  loadAnimation: none\n"),
    }) as unknown as typeof fetch;

    const runtimeConfig = await import("./runtimeConfig");
    const { useFigureDefaults: freshUseFigureDefaults } = await import(
      "./componentDefaults"
    );

    const { result } = renderHook(() => freshUseFigureDefaults());
    expect(result.current.loadAnimation).toBe("fade-up");

    runtimeConfig.loadRuntimeConfig();

    await waitFor(() => {
      expect(result.current.loadAnimation).toBe("none");
    });
  });
});
