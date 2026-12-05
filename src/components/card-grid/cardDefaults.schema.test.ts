import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { parseCardDefaults } from "./cardDefaults.schema";

let error: ReturnType<typeof vi.spyOn>;
beforeEach(() => {
  error = vi.spyOn(console, "error").mockImplementation(() => {});
});
afterEach(() => error.mockRestore());

describe("parseCardDefaults", () => {
  // The exact payloads the PROM and RealPEP grids ship (see
  // tests/fixtures/production) - they must pass through untouched.
  it.each([
    [
      "PROM excursions",
      {
        variant: "flush",
        radius: 14,
        imageHeight: 200,
        imageFit: "fill",
        loadAnimation: "fade-up",
        hoverEffect: "lift zoom",
      },
    ],
    [
      "RealPEP projects",
      {
        variant: "inset",
        background: "#eeeeee",
        radius: 10,
        padding: 16,
        imageHeight: 200,
        imageFit: "cover",
        loadAnimation: "fade-up",
        hoverEffect: "lift",
        titleSize: "1.25rem",
      },
    ],
    [
      "RealPEP excursions",
      {
        variant: "flush",
        titleSize: "1.25rem",
        imageHeight: 300,
        imageFit: "cover",
        loadAnimation: "fade-up",
        hoverEffect: "lift zoom",
        hoverIntensity: 0.5,
      },
    ],
  ])("accepts the production payload: %s", (_name, payload) => {
    expect(parseCardDefaults(payload)).toEqual(payload);
    expect(error).not.toHaveBeenCalled();
  });

  it("returns {} for absent input without a diagnostic", () => {
    expect(parseCardDefaults(undefined)).toEqual({});
    expect(parseCardDefaults(null)).toEqual({});
    expect(error).not.toHaveBeenCalled();
  });

  it.each([
    ["an array", ["variant"]],
    ["a string", "variant"],
    ["a number", 3],
  ])("rejects %s as a whole", (_label, raw) => {
    expect(parseCardDefaults(raw)).toEqual({});
    expect(error).toHaveBeenCalledOnce();
  });

  // Security boundary: identity/content props must never be injectable
  // onto every child card.
  it.each([
    "href",
    "image",
    "title",
    "subtitle",
    "alt",
    "decorative",
    "headingLevel",
  ])("refuses to inject the non-inheritable %s", (key) => {
    expect(
      parseCardDefaults({ [key]: "javascript:alert(1)", radius: 4 }),
    ).toEqual({
      radius: 4,
    });
    expect(error).toHaveBeenCalledOnce();
  });

  it("drops only the invalid key, keeping its valid siblings", () => {
    const parsed = parseCardDefaults({
      variant: "not-a-variant",
      radius: -3,
      borderOpacity: 2,
      shadow: "soft",
    });
    expect(parsed).toEqual({ shadow: "soft" });
    expect(error).toHaveBeenCalledTimes(3);
  });

  it("resolves the declared shadow alias", () => {
    expect(parseCardDefaults({ shadow: "subtle" })).toEqual({ shadow: "soft" });
  });

  it("ignores unknown keys with a diagnostic", () => {
    expect(parseCardDefaults({ nonsense: 1 })).toEqual({});
    expect(error).toHaveBeenCalledOnce();
  });
});
