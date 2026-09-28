import { safeParse } from "valibot";
import { describe, expect, it } from "vitest";
import { builtInConfig } from "./builtInConfig";
import {
  parseRuntimeConfig,
  runtimeConfigSchema,
} from "./runtimeConfig.schema";

describe("runtimeConfigSchema - valid input", () => {
  it("accepts an empty object (a config file that overrides nothing)", () => {
    const result = safeParse(runtimeConfigSchema, {});
    expect(result.success).toBe(true);
  });

  it("accepts the built-in config's own `runtime` section", () => {
    const result = safeParse(runtimeConfigSchema, builtInConfig.runtime);
    expect(result.success).toBe(true);
  });

  it("accepts a partial theme override", () => {
    const result = safeParse(runtimeConfigSchema, {
      theme: { colors: { accent: "#ff0000" } },
    });
    expect(result.success).toBe(true);
  });

  it("accepts a partial per-component defaults override", () => {
    const result = safeParse(runtimeConfigSchema, {
      components: {
        figure: { radius: 12, shadow: "medium", lightbox: true },
        "figure-grid": { columns: 3 },
        math: { display: true },
        carousel: { autoplay: false, autoplayDelay: 9000 },
        cite: { preview: false, smooth: false, highlight: false },
        bibliography: { variant: "soft", numbered: false },
        xref: { preview: false, smooth: false, highlight: false },
      },
    });
    expect(result.success).toBe(true);
  });

  it("upgrades a config still configuring the removed figure-grid rowHeight without discarding the rest of the payload", () => {
    // The exact regression this project's runtime-config schema has to
    // stay robust against going forward: `rowHeight` was a real, publicly
    // `configurableDefault: true` prop (row-height) removed as part of
    // layout="row"'s balanced-row rewrite - an already-deployed site's
    // config.yaml can still legitimately set it. A `strictObject` here
    // would reject this ENTIRE payload (theme override included) over
    // that one now-unknown key; contractDefaultsSchema's own plain
    // `v.object` instead strips just that key and keeps everything else.
    const result = safeParse(runtimeConfigSchema, {
      theme: { colors: { accent: "#ff0000" } },
      components: {
        "figure-grid": { rowHeight: 220, columns: 3 },
      },
    });
    expect(result.success).toBe(true);
    if (result.success) {
      expect(result.output).toEqual({
        theme: { colors: { accent: "#ff0000" } },
        components: { "figure-grid": { columns: 3 } },
      });
    }
  });

  it("silently strips an unknown key under components.carousel (e.g. carousel-slide content props are not configurable) rather than rejecting the whole config", () => {
    // A per-component `defaults` object degrades gracefully on an unknown
    // key instead of failing the entire runtime-config parse over it - see
    // contractDefaultsSchema's own comment (runtimeConfig.schema.ts) for
    // why: a contract prop removal (a real, supported breaking change -
    // e.g. layout="row"'s own former `rowHeight`) would otherwise mean an
    // already-deployed site's config.yaml silently loses EVERY override
    // (theme, every other component) the moment it still configures that
    // one now-gone key.
    const result = safeParse(runtimeConfigSchema, {
      components: {
        carousel: { label: "not configurable", autoplay: true },
      },
    });
    expect(result.success).toBe(true);
    if (result.success) {
      expect(result.output).toEqual({
        components: { carousel: { autoplay: true } },
      });
    }
  });

  it("accepts a partial lightbox.caption override", () => {
    const result = safeParse(runtimeConfigSchema, {
      lightbox: { caption: { maxShareOfAvailable: 0.3 } },
    });
    expect(result.success).toBe(true);
  });

  it("parseRuntimeConfig returns the parsed value on success", () => {
    expect(
      parseRuntimeConfig({ components: { math: { display: true } } }),
    ).toEqual({ components: { math: { display: true } } });
  });
});

describe("runtimeConfigSchema - invalid input", () => {
  it("rejects a wrong enum value", () => {
    const result = safeParse(runtimeConfigSchema, {
      components: { figure: { shadow: "extra-strong" } },
    });
    expect(result.success).toBe(false);
  });

  it("rejects a wrong type (a string where a number is expected)", () => {
    const result = safeParse(runtimeConfigSchema, {
      components: { figure: { radius: "12px" } },
    });
    expect(result.success).toBe(false);
  });

  it("rejects a number outside its contract-declared bounds", () => {
    const result = safeParse(runtimeConfigSchema, {
      lightbox: { caption: { maxShareOfAvailable: 1.5 } },
    });
    expect(result.success).toBe(false);
  });

  it("rejects an unknown top-level key", () => {
    const result = safeParse(runtimeConfigSchema, { notARealKey: true });
    expect(result.success).toBe(false);
  });

  it("silently strips an unknown key nested inside components.figure rather than rejecting the whole config", () => {
    const result = safeParse(runtimeConfigSchema, {
      components: { figure: { notARealProp: "x", radius: 12 } },
    });
    expect(result.success).toBe(true);
    if (result.success) {
      expect(result.output).toEqual({ components: { figure: { radius: 12 } } });
    }
  });

  it("silently strips a prop that's real on FigureProps but not configurableDefault:true (e.g. src)", () => {
    const result = safeParse(runtimeConfigSchema, {
      components: { figure: { src: "storm.png", radius: 12 } },
    });
    expect(result.success).toBe(true);
    if (result.success) {
      expect(result.output).toEqual({ components: { figure: { radius: 12 } } });
    }
  });

  it("silently strips a component prop placed under the wrong component", () => {
    // `columns` is a figure-grid-only prop, so from `components.figure`'s
    // own defaults schema it's just another unknown key.
    const result = safeParse(runtimeConfigSchema, {
      components: { figure: { columns: 3, radius: 12 } },
    });
    expect(result.success).toBe(true);
    if (result.success) {
      expect(result.output).toEqual({ components: { figure: { radius: 12 } } });
    }
  });

  it("parseRuntimeConfig throws a ValiError with a readable message on failure", () => {
    expect(() =>
      parseRuntimeConfig({ components: { figure: { shadow: "bogus" } } }),
    ).toThrow();
    try {
      parseRuntimeConfig({ components: { figure: { shadow: "bogus" } } });
      expect.unreachable();
    } catch (err) {
      expect(err).toBeInstanceOf(Error);
      expect((err as Error).message.length).toBeGreaterThan(0);
    }
  });
});
