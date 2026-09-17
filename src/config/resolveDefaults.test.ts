import { describe, expect, it, vi } from "vitest";
import {
  carouselDefaults,
  figureDefaults,
  mathDefaults,
} from "./builtInConfig";
import { resolveComponentDefaults, resolvePropValue } from "./resolveDefaults";

describe("resolveComponentDefaults", () => {
  it("returns the built-in defaults unchanged when no override is given", () => {
    expect(resolveComponentDefaults("figure", figureDefaults)).toEqual(
      figureDefaults,
    );
    expect(
      resolveComponentDefaults("figure", figureDefaults, undefined),
    ).toEqual(figureDefaults);
    expect(resolveComponentDefaults("figure", figureDefaults, null)).toEqual(
      figureDefaults,
    );
  });

  it("overrides only the keys present in the override object", () => {
    const resolved = resolveComponentDefaults("figure", figureDefaults, {
      radius: 20,
    });
    expect(resolved.radius).toBe(20);
    expect(resolved.shadow).toBe(figureDefaults.shadow);
    expect(resolved.fit).toBe(figureDefaults.fit);
  });

  it("an explicit `false` override always wins - never collapsed into the built-in default (design.md §20)", () => {
    expect(figureDefaults.hideLightboxCaption).toBe(true); // built-in itself is already true; prove true -> override false actually takes effect
    const resolved = resolveComponentDefaults("figure", figureDefaults, {
      hideLightboxCaption: false,
    });
    expect(resolved.hideLightboxCaption).toBe(false);
  });

  it("an override key set to `undefined` is treated as absent (falls back to the built-in), since a plain object can't distinguish the two", () => {
    const resolved = resolveComponentDefaults("figure", figureDefaults, {
      radius: undefined,
    });
    expect(resolved.radius).toBe(figureDefaults.radius);
  });

  it("drops an unknown key with a single console.warn, not a thrown error", () => {
    const spy = vi.spyOn(console, "warn").mockImplementation(() => {});
    const resolved = resolveComponentDefaults("figure", figureDefaults, {
      // @ts-expect-error - deliberately an invalid override key for this test
      notARealProp: "x",
    });
    expect(spy).toHaveBeenCalledOnce();
    expect(spy.mock.calls[0]?.[0]).toContain("notARealProp");
    expect(resolved).not.toHaveProperty("notARealProp");
    spy.mockRestore();
  });

  it("warns only once per (component, key) across repeated calls", () => {
    const spy = vi.spyOn(console, "warn").mockImplementation(() => {});
    for (let i = 0; i < 5; i++) {
      resolveComponentDefaults("figure", figureDefaults, {
        // @ts-expect-error - deliberately an invalid override key for this test
        stillNotReal: "x",
      });
    }
    expect(spy).toHaveBeenCalledOnce();
    spy.mockRestore();
  });

  it("drops a src/alt/title-style content prop even though it exists on FigureProps - it's real but not configurableDefault:true", () => {
    const spy = vi.spyOn(console, "warn").mockImplementation(() => {});
    const resolved = resolveComponentDefaults("figure", figureDefaults, {
      // @ts-expect-error - src is a real FigureProps key but not a configurable default
      src: "storm.png",
    });
    expect(spy).toHaveBeenCalledOnce();
    expect(resolved).not.toHaveProperty("src");
    spy.mockRestore();
  });

  it("works for every registered component, not just figure", () => {
    expect(
      resolveComponentDefaults("math", mathDefaults, { display: true }).display,
    ).toBe(true);
    expect(
      resolveComponentDefaults("carousel", carouselDefaults, {
        autoplayDelay: 9000,
      }).autoplayDelay,
    ).toBe(9000);
  });

  it("rejects an override key that IS a real prop on a DIFFERENT component's contract but not this one", () => {
    const spy = vi.spyOn(console, "warn").mockImplementation(() => {});
    // "columns" is a real figure-grid prop, not a figure prop.
    const resolved = resolveComponentDefaults("figure", figureDefaults, {
      // @ts-expect-error - columns is not a Figure prop
      columns: 4,
    });
    expect(spy).toHaveBeenCalledOnce();
    expect(resolved).not.toHaveProperty("columns");
    spy.mockRestore();
  });
});

describe("resolvePropValue - precedence and provenance", () => {
  it('uses the built-in value with source "builtin" when nothing else is given', () => {
    expect(resolvePropValue<boolean>(undefined, undefined, true)).toEqual({
      value: true,
      source: "builtin",
    });
  });

  it("a runtime value beats the built-in", () => {
    expect(resolvePropValue<boolean>(undefined, false, true)).toEqual({
      value: false,
      source: "runtime",
    });
  });

  it("an explicit value beats both runtime and built-in", () => {
    expect(resolvePropValue<string>("card", "outline", "frame")).toEqual({
      value: "card",
      source: "explicit",
    });
  });

  it("explicit `false` wins over a runtime `true` and a built-in `true` - the naive-`??`-resolver failure mode this exists to prevent", () => {
    expect(resolvePropValue<boolean>(false, true, true)).toEqual({
      value: false,
      source: "explicit",
    });
  });

  it("runtime `false` wins over a built-in `true`", () => {
    expect(resolvePropValue<boolean>(undefined, false, true)).toEqual({
      value: false,
      source: "runtime",
    });
  });

  it("explicit `0` (a legitimate numeric value) wins over a non-zero runtime/built-in value", () => {
    expect(resolvePropValue<number>(0, 5, 10)).toEqual({
      value: 0,
      source: "explicit",
    });
  });

  it("explicit empty string wins over a non-empty runtime/built-in value", () => {
    expect(resolvePropValue<string>("", "x", "y")).toEqual({
      value: "",
      source: "explicit",
    });
  });
});
