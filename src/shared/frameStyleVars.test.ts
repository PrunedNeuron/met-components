import { describe, expect, it } from "vitest";
import { buildFrameStyleVars } from "./frameStyleVars";

/**
 * `buildFrameStyleVars` is the single source of truth for every
 * appearance-related CSS custom property Figure/FigureGrid write - both
 * the plain, always-declared tokens (--met-figure-shadow, etc.) and the
 * override-only tokens variant="modern" (and any future preset variant)
 * reads on top of its own literal defaults (--met-figure-shadow-override,
 * etc. - see this file's own comment). Had zero direct unit tests before
 * this change despite that central role; this file covers every branch
 * for both var families.
 */
describe("buildFrameStyleVars", () => {
  it("always sets display: contents", () => {
    const style = buildFrameStyleVars({});
    expect(style.display).toBe("contents");
  });

  describe("width / captionMinWidth", () => {
    it("width: only a positive, finite value is written - 0/undefined/negative are all omitted", () => {
      expect(
        (buildFrameStyleVars({ width: 400 }) as Record<string, string>)[
          "--met-figure-max-width"
        ],
      ).toBe("400px");
      expect(
        (buildFrameStyleVars({ width: 0 }) as Record<string, string>)[
          "--met-figure-max-width"
        ],
      ).toBeUndefined();
      expect(
        (buildFrameStyleVars({ width: -10 }) as Record<string, string>)[
          "--met-figure-max-width"
        ],
      ).toBeUndefined();
      expect(
        (buildFrameStyleVars({}) as Record<string, string>)[
          "--met-figure-max-width"
        ],
      ).toBeUndefined();
    });

    it("captionMinWidth: 0 IS written (isNonNegative, not isPositive) - a meaningful explicit value, unlike width", () => {
      expect(
        (buildFrameStyleVars({ captionMinWidth: 0 }) as Record<string, string>)[
          "--met-caption-min-width"
        ],
      ).toBe("0px");
      expect(
        (
          buildFrameStyleVars({ captionMinWidth: 250 }) as Record<
            string,
            string
          >
        )["--met-caption-min-width"],
      ).toBe("250px");
      expect(
        (buildFrameStyleVars({}) as Record<string, string>)[
          "--met-caption-min-width"
        ],
      ).toBeUndefined();
    });
  });

  describe("radius (plain + override)", () => {
    it("undefined: neither var is written", () => {
      const style = buildFrameStyleVars({}) as Record<string, string>;
      expect(style["--met-figure-radius"]).toBeUndefined();
      expect(style["--met-figure-radius-override"]).toBeUndefined();
    });
    it("0: both vars are written (isNonNegative)", () => {
      const style = buildFrameStyleVars({ radius: 0 }) as Record<
        string,
        string
      >;
      expect(style["--met-figure-radius"]).toBe("0px");
      expect(style["--met-figure-radius-override"]).toBe("0px");
    });
    it("a positive value: both vars are written with the same px value", () => {
      const style = buildFrameStyleVars({ radius: 12 }) as Record<
        string,
        string
      >;
      expect(style["--met-figure-radius"]).toBe("12px");
      expect(style["--met-figure-radius-override"]).toBe("12px");
    });
  });

  describe("shadow (plain + override)", () => {
    it("undefined: neither var is written", () => {
      const style = buildFrameStyleVars({}) as Record<string, string>;
      expect(style["--met-figure-shadow"]).toBeUndefined();
      expect(style["--met-figure-shadow-override"]).toBeUndefined();
    });
    it.each(["none", "soft", "medium", "strong"] as const)(
      'shadow="%s": both vars are written with the same resolved preset value',
      (shadow) => {
        const style = buildFrameStyleVars({ shadow }) as Record<string, string>;
        expect(style["--met-figure-shadow"]).toBeTruthy();
        expect(style["--met-figure-shadow-override"]).toBe(
          style["--met-figure-shadow"],
        );
      },
    );
  });

  describe("accentColor / background (no override variant - stay plain-only)", () => {
    it("accentColor: written when set, omitted when not", () => {
      expect(
        (
          buildFrameStyleVars({ accentColor: "#ff0000" }) as Record<
            string,
            string
          >
        )["--met-figure-accent"],
      ).toBe("#ff0000");
      expect(
        (buildFrameStyleVars({}) as Record<string, string>)[
          "--met-figure-accent"
        ],
      ).toBeUndefined();
    });
    it("background: written to the single shared --met-figure-bg var - no separate override var exists for it, keeping its media-only meaning under any variant", () => {
      const style = buildFrameStyleVars({ background: "#f7f7f7" }) as Record<
        string,
        string
      >;
      expect(style["--met-figure-bg"]).toBe("#f7f7f7");
      expect(style["--met-figure-bg-override"]).toBeUndefined();
    });
  });

  describe("borderWidth (plain + override)", () => {
    it("undefined: neither var is written", () => {
      const style = buildFrameStyleVars({}) as Record<string, string>;
      expect(style["--met-figure-border-width"]).toBeUndefined();
      expect(style["--met-figure-border-width-override"]).toBeUndefined();
    });
    it("0: both vars are written", () => {
      const style = buildFrameStyleVars({ borderWidth: 0 }) as Record<
        string,
        string
      >;
      expect(style["--met-figure-border-width"]).toBe("0px");
      expect(style["--met-figure-border-width-override"]).toBe("0px");
    });
    it("a positive value: both vars are written with the same px value", () => {
      const style = buildFrameStyleVars({ borderWidth: 3 }) as Record<
        string,
        string
      >;
      expect(style["--met-figure-border-width"]).toBe("3px");
      expect(style["--met-figure-border-width-override"]).toBe("3px");
    });
  });

  describe("borderColor (plain + override)", () => {
    it("undefined: neither var is written", () => {
      const style = buildFrameStyleVars({}) as Record<string, string>;
      expect(style["--met-figure-border-color"]).toBeUndefined();
      expect(style["--met-figure-border-color-override"]).toBeUndefined();
    });
    it("set: both vars are written with the same value", () => {
      const style = buildFrameStyleVars({
        borderColor: "#123456",
      }) as Record<string, string>;
      expect(style["--met-figure-border-color"]).toBe("#123456");
      expect(style["--met-figure-border-color-override"]).toBe("#123456");
    });
  });

  describe("borderOpacity (plain + override)", () => {
    it("undefined: neither var is written", () => {
      const style = buildFrameStyleVars({}) as Record<string, string>;
      expect(style["--met-figure-border-opacity"]).toBeUndefined();
      expect(style["--met-figure-border-opacity-override"]).toBeUndefined();
    });
    it("0: both vars are written", () => {
      const style = buildFrameStyleVars({ borderOpacity: 0 }) as Record<
        string,
        string
      >;
      expect(style["--met-figure-border-opacity"]).toBe("0");
      expect(style["--met-figure-border-opacity-override"]).toBe("0");
    });
    it("a mid-range value: both vars are written unchanged", () => {
      const style = buildFrameStyleVars({ borderOpacity: 0.42 }) as Record<
        string,
        string
      >;
      expect(style["--met-figure-border-opacity"]).toBe("0.42");
      expect(style["--met-figure-border-opacity-override"]).toBe("0.42");
    });
    it("out-of-range values are clamped to [0, 1] identically for both vars", () => {
      const tooHigh = buildFrameStyleVars({ borderOpacity: 5 }) as Record<
        string,
        string
      >;
      expect(tooHigh["--met-figure-border-opacity"]).toBe("1");
      expect(tooHigh["--met-figure-border-opacity-override"]).toBe("1");

      const tooLow = buildFrameStyleVars({ borderOpacity: -2 }) as Record<
        string,
        string
      >;
      expect(tooLow["--met-figure-border-opacity"]).toBe("0");
      expect(tooLow["--met-figure-border-opacity-override"]).toBe("0");
    });
  });

  describe("hoverIntensity / hoverDuration (unaffected by the override mechanism)", () => {
    it("hoverIntensity: 0 is written (isNonNegative), undefined is omitted", () => {
      expect(
        (buildFrameStyleVars({ hoverIntensity: 0 }) as Record<string, string>)[
          "--met-figure-hover-intensity"
        ],
      ).toBe("0");
      expect(
        (buildFrameStyleVars({}) as Record<string, string>)[
          "--met-figure-hover-intensity"
        ],
      ).toBeUndefined();
    });
    it("hoverDuration: a positive value is written in seconds, undefined is omitted", () => {
      expect(
        (buildFrameStyleVars({ hoverDuration: 0.3 }) as Record<string, string>)[
          "--met-figure-hover-duration"
        ],
      ).toBe("0.3s");
      expect(
        (buildFrameStyleVars({}) as Record<string, string>)[
          "--met-figure-hover-duration"
        ],
      ).toBeUndefined();
    });
  });
});
