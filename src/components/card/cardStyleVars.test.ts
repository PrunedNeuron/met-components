import { describe, expect, it } from "vitest";
import { buildCardStyleVars } from "./cardStyleVars";

describe("buildCardStyleVars", () => {
  it("writes nothing when no props are explicit", () => {
    expect(buildCardStyleVars({})).toEqual({});
  });

  it("writes both the ordinary and the parallel override variable for an explicit radius", () => {
    const vars = buildCardStyleVars({ radius: 8 }) as Record<string, unknown>;
    expect(vars["--met-card-radius"]).toBe("8px");
    expect(vars["--met-card-radius-override"]).toBe("8px");
  });

  it("writes both variables for an explicit shadow preset, resolved to its real CSS value", () => {
    const vars = buildCardStyleVars({ shadow: "strong" }) as Record<
      string,
      unknown
    >;
    expect(vars["--met-card-shadow"]).toBeTruthy();
    expect(vars["--met-card-shadow"]).toBe(vars["--met-card-shadow-override"]);
  });

  it("never writes an override variable for a prop that was not given at all", () => {
    const vars = buildCardStyleVars({ radius: 8 }) as Record<string, unknown>;
    expect("--met-card-shadow-override" in vars).toBe(false);
    expect("--met-card-bg-override" in vars).toBe(false);
  });

  it("clamps borderOpacity into [0, 1] for both variables", () => {
    const vars = buildCardStyleVars({ borderOpacity: 1.5 }) as Record<
      string,
      unknown
    >;
    expect(vars["--met-card-border-opacity"]).toBe("1");
    expect(vars["--met-card-border-opacity-override"]).toBe("1");
  });

  it("rejects a negative radius/padding/borderWidth rather than writing an invalid CSS length", () => {
    const vars = buildCardStyleVars({
      radius: -4,
      padding: -1,
      borderWidth: -2,
    }) as Record<string, unknown>;
    expect("--met-card-radius" in vars).toBe(false);
    expect("--met-card-padding" in vars).toBe(false);
    expect("--met-card-border-width" in vars).toBe(false);
  });

  it("honors a zero imageHeight - the contract's own declared minimum, not silently dropped", () => {
    const vars = buildCardStyleVars({ imageHeight: 0 }) as Record<
      string,
      unknown
    >;
    expect(vars["--met-card-image-height"]).toBe("0px");
    expect(vars["--met-card-image-height-override"]).toBe("0px");
  });

  it("rejects a negative imageHeight", () => {
    const vars = buildCardStyleVars({ imageHeight: -5 }) as Record<
      string,
      unknown
    >;
    expect("--met-card-image-height" in vars).toBe(false);
  });

  it("writes titleSize verbatim, in any CSS unit, without an override counterpart (no variant preset defines a competing title-size default)", () => {
    const vars = buildCardStyleVars({
      titleSize: "1.25rem",
    }) as Record<string, unknown>;
    expect(vars["--met-card-title-size"]).toBe("1.25rem");
    expect("--met-card-title-size-override" in vars).toBe(false);
  });

  it("passes through arbitrary valid CSS font-size expressions for titleSize unchanged - never appends px or otherwise reinterprets the unit", () => {
    for (const value of ["20px", "1.2em", "clamp(1.1rem, 1.5vw, 1.3rem)"]) {
      const vars = buildCardStyleVars({ titleSize: value }) as Record<
        string,
        unknown
      >;
      expect(vars["--met-card-title-size"]).toBe(value);
    }
  });

  it("writes nothing for titleSize when not given at all - the CSS default (card-base.css's 1.0625rem) applies", () => {
    const vars = buildCardStyleVars({}) as Record<string, unknown>;
    expect("--met-card-title-size" in vars).toBe(false);
  });

  it("writes textColor/mutedColor/accentColor without an override counterpart (not part of the preset-override system)", () => {
    const vars = buildCardStyleVars({
      textColor: "#111",
      mutedColor: "#222",
      accentColor: "#333",
    }) as Record<string, unknown>;
    expect(vars["--met-card-text"]).toBe("#111");
    expect(vars["--met-card-muted"]).toBe("#222");
    expect(vars["--met-card-accent"]).toBe("#333");
    expect("--met-card-text-override" in vars).toBe(false);
  });
});
