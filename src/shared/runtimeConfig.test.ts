import { afterEach, describe, expect, it, vi } from "vitest";
import { parseRuntimeYaml } from "./runtimeConfig";

describe("parseRuntimeYaml", () => {
  it("parses flat scalar values - strings, numbers, booleans, null", () => {
    const result = parseRuntimeYaml(
      [
        "str: fade-up",
        'quoted: "hello world"',
        "single: 'hi'",
        "num: 4",
        "float: 0.5",
        "bool-true: true",
        "bool-false: false",
        "nothing: null",
        "tilde: ~",
      ].join("\n"),
    );
    expect(result).toEqual({
      str: "fade-up",
      quoted: "hello world",
      single: "hi",
      num: 4,
      float: 0.5,
      "bool-true": true,
      "bool-false": false,
      nothing: null,
      tilde: null,
    });
  });

  it("parses nested mappings via 2-space indentation", () => {
    const result = parseRuntimeYaml(
      ["frame:", "  lightbox: false", "figure-grid:", "  columns: 4"].join(
        "\n",
      ),
    );
    expect(result).toEqual({
      frame: { lightbox: false },
      "figure-grid": { columns: 4 },
    });
  });

  it("ignores blank lines and full-line comments", () => {
    const result = parseRuntimeYaml(
      [
        "# a comment",
        "",
        "frame:",
        "  # nested comment",
        "  lightbox: true",
      ].join("\n"),
    );
    expect(result).toEqual({ frame: { lightbox: true } });
  });

  it("strips a trailing comment on a scalar line", () => {
    const result = parseRuntimeYaml("columns: 4 # a trailing note");
    expect(result).toEqual({ columns: 4 });
  });

  it("throws on a tab character - the deliberately small subset supports spaces only", () => {
    expect(() => parseRuntimeYaml("frame:\n\tlightbox: false")).toThrow();
  });

  it("throws on an unparseable line (not a key: value pair)", () => {
    expect(() => parseRuntimeYaml("- a list item")).toThrow();
  });

  it("treats a same-indent line after an empty section as a sibling key, not an error - deliberately lenient about exact indentation depth, not full YAML", () => {
    const result = parseRuntimeYaml(["frame:", "lightbox: false"].join("\n"));
    expect(result).toEqual({ frame: {}, lightbox: false });
  });
});

describe("loadRuntimeConfig / getRuntimeComponentDefaults / subscribeRuntimeConfig", () => {
  const originalFetch = globalThis.fetch;

  afterEach(() => {
    globalThis.fetch = originalFetch;
    vi.resetModules();
  });

  it("applies the fetched config.yaml's defaults and notifies subscribers", async () => {
    globalThis.fetch = vi.fn().mockResolvedValue({
      ok: true,
      text: () => Promise.resolve("frame:\n  lightbox: false\n"),
    }) as unknown as typeof fetch;

    const mod = await import("./runtimeConfig");
    const onChange = vi.fn();
    mod.subscribeRuntimeConfig(onChange);
    mod.loadRuntimeConfig();

    await vi.waitFor(() => {
      expect(onChange).toHaveBeenCalled();
    });
    expect(mod.getRuntimeComponentDefaults()).toEqual({
      frame: { lightbox: false },
    });
  });

  it("silently keeps empty defaults on a 404 (no config.yaml deployed) - the expected common case", async () => {
    globalThis.fetch = vi.fn().mockResolvedValue({
      ok: false,
      status: 404,
    }) as unknown as typeof fetch;

    const mod = await import("./runtimeConfig");
    mod.loadRuntimeConfig();

    // Give the fetch promise chain a tick to settle.
    await new Promise((r) => setTimeout(r, 0));
    expect(mod.getRuntimeComponentDefaults()).toEqual({});
  });

  it("warns once and keeps empty defaults when config.yaml exists but fails to parse", async () => {
    globalThis.fetch = vi.fn().mockResolvedValue({
      ok: true,
      text: () => Promise.resolve("- not a mapping at all"),
    }) as unknown as typeof fetch;
    const warnSpy = vi.spyOn(console, "warn").mockImplementation(() => {});

    const mod = await import("./runtimeConfig");
    mod.loadRuntimeConfig();

    await vi.waitFor(() => {
      expect(warnSpy).toHaveBeenCalled();
    });
    expect(mod.getRuntimeComponentDefaults()).toEqual({});
    warnSpy.mockRestore();
  });

  it("only fetches once even if loadRuntimeConfig is called multiple times", async () => {
    const fetchMock = vi.fn().mockResolvedValue({
      ok: false,
      status: 404,
    });
    globalThis.fetch = fetchMock as unknown as typeof fetch;

    const mod = await import("./runtimeConfig");
    mod.loadRuntimeConfig();
    mod.loadRuntimeConfig();
    mod.loadRuntimeConfig();

    await new Promise((r) => setTimeout(r, 0));
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });
});
