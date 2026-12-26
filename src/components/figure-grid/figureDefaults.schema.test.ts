import { describe, expect, it, vi } from "vitest";
import { inheritablePropKeys } from "../../contracts/componentContract";
import { figureContract } from "../../contracts/figure.contract";
import { parseFigureDefaults } from "./figureDefaults.schema";

describe("parseFigureDefaults", () => {
  it("returns {} for undefined/null input", () => {
    expect(parseFigureDefaults(undefined)).toEqual({});
    expect(parseFigureDefaults(null)).toEqual({});
  });

  it("returns {} and logs a diagnostic for non-object input", () => {
    const errorSpy = vi.spyOn(console, "error").mockImplementation(() => {});
    expect(parseFigureDefaults("not an object")).toEqual({});
    expect(parseFigureDefaults(42)).toEqual({});
    expect(parseFigureDefaults(["array"])).toEqual({});
    expect(errorSpy).toHaveBeenCalledTimes(3);
    errorSpy.mockRestore();
  });

  it("passes through a valid inheritable key/value", () => {
    expect(parseFigureDefaults({ fit: "cover" })).toEqual({ fit: "cover" });
    expect(parseFigureDefaults({ lightbox: true, maxZoom: 6 })).toEqual({
      lightbox: true,
      maxZoom: 6,
    });
  });

  it("drops a key that isn't marked inheritable on figureContract, with a diagnostic, keeping the rest", () => {
    const errorSpy = vi.spyOn(console, "error").mockImplementation(() => {});
    // `src` is a real Figure prop but not inheritable (it's per-image,
    // sharing it across a whole collection makes no sense).
    expect(parseFigureDefaults({ src: "a.png", fit: "cover" })).toEqual({
      fit: "cover",
    });
    expect(errorSpy).toHaveBeenCalledWith(
      expect.stringContaining("figureDefaults.src"),
    );
    errorSpy.mockRestore();
  });

  it("drops a key with a value that fails validation against its contract type, keeping the rest", () => {
    const errorSpy = vi.spyOn(console, "error").mockImplementation(() => {});
    expect(
      parseFigureDefaults({ fit: "not-a-real-fit-value", variant: "card" }),
    ).toEqual({ variant: "card" });
    expect(errorSpy).toHaveBeenCalledWith(
      expect.stringContaining("figureDefaults.fit"),
    );
    errorSpy.mockRestore();
  });

  it("drops a wrong-typed value for a numeric key", () => {
    const errorSpy = vi.spyOn(console, "error").mockImplementation(() => {});
    expect(parseFigureDefaults({ maxZoom: "six" })).toEqual({});
    errorSpy.mockRestore();
  });

  it("enforces numeric bounds from the contract (e.g. maxZoom's min: 1)", () => {
    const errorSpy = vi.spyOn(console, "error").mockImplementation(() => {});
    expect(parseFigureDefaults({ maxZoom: 0 })).toEqual({});
    expect(parseFigureDefaults({ maxZoom: 1 })).toEqual({ maxZoom: 1 });
    errorSpy.mockRestore();
  });

  it("accepts every documented inheritable key together", () => {
    const errorSpy = vi.spyOn(console, "error").mockImplementation(() => {});
    const result = parseFigureDefaults({
      captionAlign: "center",
      captionStyle: "badge",
      captionTextWrap: "pretty",
      captionJustify: "always",
      captionMinWidth: 400,
      captionPosition: "top",
      captionDivider: "line",
      variant: "card",
      radius: 8,
      shadow: "soft",
      accentColor: "#ff0000",
      background: "#000000",
      borderWidth: 2,
      borderColor: "#eeeeee",
      borderOpacity: 0.5,
      hoverEffect: "zoom",
      hoverIntensity: 1.5,
      hoverDuration: 0.3,
      loadAnimation: "fade",
      lightbox: true,
      zoomable: true,
      maxZoom: 8,
      hideLightboxCaption: true,
      showLightboxCaption: false,
      fit: "cover",
      captionOverlay: "hover",
      badgeVariant: "dark",
      badgePosition: "top-left",
      badgeInset: "9% 16%",
    });
    expect(errorSpy).not.toHaveBeenCalled();
    // Derived from the contract itself, not a hardcoded count - stays
    // correct if a future Figure prop's `inheritable` flag changes.
    expect(Object.keys(result)).toHaveLength(
      inheritablePropKeys(figureContract).length,
    );
    errorSpy.mockRestore();
  });
});
