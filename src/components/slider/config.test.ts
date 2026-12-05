import { describe, expect, it } from "vitest";
import {
  radiusPx,
  resolveConfig,
  resolveMobileVariant,
  resolveVariant,
  type SliderHost,
  safeColor,
  safeCssValue,
  toRatio,
} from "./config";

const host = (props: Record<string, unknown> = {}) =>
  Object.assign(document.createElement("div"), props) as unknown as SliderHost;

describe("resolveVariant", () => {
  it("accepts the seven variants and falls back to classic", () => {
    for (const v of [
      "classic",
      "hero",
      "gallery",
      "cards",
      "thumbs",
      "editorial",
    ]) {
      expect(resolveVariant(v)).toBe(v);
    }
    expect(resolveVariant("nope")).toBe("classic");
    expect(resolveVariant(undefined)).toBe("classic");
  });
});

describe("resolveConfig", () => {
  it("gives every variant its own pagination and alignment, which attributes override", () => {
    expect(resolveConfig(host({ variant: "hero" })).pagination).toBe(
      "progress",
    );
    expect(resolveConfig(host({ variant: "thumbs" })).pagination).toBe(
      "thumbs",
    );
    expect(resolveConfig(host({ variant: "editorial" })).pagination).toBe(
      "counter",
    );
    expect(
      resolveConfig(host({ variant: "cards", align: "center" })).align,
    ).toBe("center");
    expect(
      resolveConfig(host({ variant: "hero", pagination: "counter" }))
        .pagination,
    ).toBe("counter");
    expect(
      resolveConfig(host({ variant: "hero", pagination: "bogus" })).pagination,
    ).toBe("progress");
  });

  it("clamps the numbers and keeps safe defaults", () => {
    const c = resolveConfig(
      host({ autoplayDelay: 10, headingLevel: 9, initialSlide: -4 }),
    );
    expect(c.delay).toBe(1000);
    expect(c.headingLevel).toBe(6);
    expect(c.initial).toBe(0);
    expect(c.autoplay).toBe(false);
    expect(c.arrows).toBe(true);
    expect(c.keyboard).toBe(true);
    expect(c.wheel).toBe(false);
    expect(c.labels.region).toBe("Image slider");
  });
});

describe("toRatio", () => {
  it("reads `a/b`, `a:b` and a bare number; auto and junk are null", () => {
    expect(toRatio("16/9")).toBe("16 / 9");
    expect(toRatio("4 : 3")).toBe("4 / 3");
    expect(toRatio("1.5")).toBe("1.5 / 1");
    expect(toRatio("auto")).toBeNull();
    expect(toRatio("0/5")).toBeNull();
    expect(toRatio("wide")).toBeNull();
  });
});

describe("safeCssValue", () => {
  it("never lets a value leave its custom property", () => {
    expect(safeCssValue("12px")).toBe("12px");
    expect(safeCssValue("center 20%")).toBe("center 20%");
    for (const bad of [
      "1px; color: red",
      "url(x)",
      "a}b",
      "/* x */",
      "x".repeat(200),
    ]) {
      expect(safeCssValue(bad)).toBeNull();
    }
    expect(safeCssValue("  ")).toBeNull();
  });
});

describe("phones: mobile-variant", () => {
  it("is a valid mobile-variant, else the variant, else classic", () => {
    expect(
      resolveMobileVariant(host({ variant: "hero", mobileVariant: "cards" })),
    ).toBe("cards");
    expect(resolveMobileVariant(host({ variant: "gallery" }))).toBe("gallery");
    expect(
      resolveMobileVariant(host({ variant: "gallery", mobileVariant: "nope" })),
    ).toBe("gallery");
    expect(resolveMobileVariant(host({ variant: "nope" }))).toBe("classic");
  });

  it("the narrow tier takes its defaults from the phone preset; attributes still win", () => {
    const h = host({ variant: "classic", mobileVariant: "cards" });
    const wide = resolveConfig(h, "wide");
    const narrow = resolveConfig(h, "narrow");
    expect([wide.variant, wide.loop]).toEqual(["classic", true]);
    expect([narrow.variant, narrow.loop, narrow.pagination]).toEqual([
      "cards",
      false,
      "dots",
    ]);
    expect(resolveConfig(host({ variant: "hero" }), "narrow").pagination).toBe(
      "progress",
    );
    expect(
      resolveConfig(
        host({ variant: "classic", mobileVariant: "hero", pagination: "dots" }),
        "narrow",
      ).pagination,
    ).toBe("dots");
  });
});

describe("styling props", () => {
  it("accept the colors the server accepts, and nothing that could leave the property", () => {
    for (const ok of [
      "#c2410c",
      "teal",
      "rgb(0 0 0 / 0.1)",
      "oklch(70% 0.1 200)",
    ]) {
      expect(safeColor(ok)).toBe(ok);
    }
    for (const bad of [
      "red; background: url(x)",
      "var(--x)",
      "url(x)",
      "#12",
      "",
      undefined,
    ]) {
      expect(safeColor(bad)).toBeNull();
    }
  });

  it("radius is a non-negative number of px", () => {
    expect(radiusPx(0)).toBe("0px");
    expect(radiusPx(12.5)).toBe("12.5px");
    expect(radiusPx(-1)).toBeNull();
    expect(radiusPx(Number.NaN)).toBeNull();
    expect(radiusPx(undefined)).toBeNull();
  });
});
