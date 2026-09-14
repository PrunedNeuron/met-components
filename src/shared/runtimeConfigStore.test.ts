import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { builtInConfig } from "../config/builtInConfig";
import {
  __resetRuntimeConfigForTests,
  getRuntimeConfig,
  loadRuntimeConfig,
  subscribeRuntimeConfig,
} from "./runtimeConfigStore";

function mockFetchJson(body: unknown, ok = true, status = 200) {
  return vi.fn().mockResolvedValue({
    ok,
    status,
    statusText: ok ? "OK" : "Error",
    json: () => Promise.resolve(body),
  });
}

beforeEach(() => {
  __resetRuntimeConfigForTests();
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("getRuntimeConfig", () => {
  it("returns builtInConfig.runtime before anything has loaded", () => {
    expect(getRuntimeConfig()).toEqual(builtInConfig.runtime);
  });
});

describe("loadRuntimeConfig", () => {
  it("merges a valid override onto the current config", async () => {
    vi.stubGlobal(
      "fetch",
      mockFetchJson({ theme: { colors: { accent: "#ff0000" } } }),
    );

    await loadRuntimeConfig("/config.json");

    expect(getRuntimeConfig().theme.colors.accent).toBe("#ff0000");
  });

  it("deep-merges - untouched nested keys keep their previous value", async () => {
    vi.stubGlobal(
      "fetch",
      mockFetchJson({ theme: { colors: { accent: "#ff0000" } } }),
    );

    await loadRuntimeConfig("/config.json");

    const theme = getRuntimeConfig().theme;
    expect(theme.colors.accent).toBe("#ff0000");
    expect(theme.colors.text).toBe(builtInConfig.runtime.theme.colors.text);
    expect(theme.radius).toEqual(builtInConfig.runtime.theme.radius);
    expect(getRuntimeConfig().lightbox).toEqual(builtInConfig.runtime.lightbox);
  });

  it("layers successive loads - a second load merges onto the first's already-merged result", async () => {
    vi.stubGlobal(
      "fetch",
      mockFetchJson({ theme: { colors: { accent: "#111111" } } }),
    );
    await loadRuntimeConfig("/config.json");

    vi.stubGlobal(
      "fetch",
      mockFetchJson({ theme: { colors: { text: "#222222" } } }),
    );
    await loadRuntimeConfig("/config.json");

    const colors = getRuntimeConfig().theme.colors;
    expect(colors.accent).toBe("#111111");
    expect(colors.text).toBe("#222222");
  });

  it("merges runtime.components.<name>.defaults for a real component", async () => {
    vi.stubGlobal(
      "fetch",
      mockFetchJson({ components: { figure: { variant: "card" } } }),
    );

    await loadRuntimeConfig("/config.json");

    expect(getRuntimeConfig().components.figure.variant).toBe("card");
  });

  it("fails open on a network error - config stays unchanged, logs a diagnostic", async () => {
    const errorSpy = vi.spyOn(console, "error").mockImplementation(() => {});
    vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new Error("offline")));

    await loadRuntimeConfig("/config.json");

    expect(getRuntimeConfig()).toEqual(builtInConfig.runtime);
    expect(errorSpy).toHaveBeenCalled();
  });

  it("fails open on a non-ok response", async () => {
    const errorSpy = vi.spyOn(console, "error").mockImplementation(() => {});
    vi.stubGlobal("fetch", mockFetchJson({}, false, 404));

    await loadRuntimeConfig("/config.json");

    expect(getRuntimeConfig()).toEqual(builtInConfig.runtime);
    expect(errorSpy).toHaveBeenCalled();
  });

  it("fails open when the response body isn't valid JSON", async () => {
    const errorSpy = vi.spyOn(console, "error").mockImplementation(() => {});
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue({
        ok: true,
        status: 200,
        statusText: "OK",
        json: () => Promise.reject(new SyntaxError("Unexpected token")),
      }),
    );

    await loadRuntimeConfig("/config.json");

    expect(getRuntimeConfig()).toEqual(builtInConfig.runtime);
    expect(errorSpy).toHaveBeenCalled();
  });

  it("fails open when the payload doesn't validate against the schema", async () => {
    const errorSpy = vi.spyOn(console, "error").mockImplementation(() => {});
    vi.stubGlobal(
      "fetch",
      mockFetchJson({ theme: { colors: { accent: 42 } } }), // wrong type
    );

    await loadRuntimeConfig("/config.json");

    expect(getRuntimeConfig()).toEqual(builtInConfig.runtime);
    expect(errorSpy).toHaveBeenCalled();
  });

  it("fails open on an unknown top-level key (strictObject)", async () => {
    const errorSpy = vi.spyOn(console, "error").mockImplementation(() => {});
    vi.stubGlobal("fetch", mockFetchJson({ notARealKey: true }));

    await loadRuntimeConfig("/config.json");

    expect(getRuntimeConfig()).toEqual(builtInConfig.runtime);
    expect(errorSpy).toHaveBeenCalled();
  });
});

describe("subscribeRuntimeConfig", () => {
  it("notifies subscribers once after a successful load", async () => {
    vi.stubGlobal(
      "fetch",
      mockFetchJson({ theme: { colors: { accent: "#abcabc" } } }),
    );
    const listener = vi.fn();
    subscribeRuntimeConfig(listener);

    await loadRuntimeConfig("/config.json");

    expect(listener).toHaveBeenCalledTimes(1);
  });

  it("does not notify subscribers after a failed load", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new Error("offline")));
    const listener = vi.fn();
    subscribeRuntimeConfig(listener);

    await loadRuntimeConfig("/config.json");

    expect(listener).not.toHaveBeenCalled();
  });

  it("stops notifying once unsubscribed", async () => {
    vi.stubGlobal(
      "fetch",
      mockFetchJson({ theme: { colors: { accent: "#abcabc" } } }),
    );
    const listener = vi.fn();
    const unsubscribe = subscribeRuntimeConfig(listener);
    unsubscribe();

    await loadRuntimeConfig("/config.json");

    expect(listener).not.toHaveBeenCalled();
  });
});
