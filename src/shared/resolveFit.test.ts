import { describe, expect, it } from "vitest";
import { resolveFitModifier } from "./resolveFit";

describe("resolveFitModifier", () => {
  it("adds 'natural' for fit='responsive'", () => {
    const applied = new Set<string>();
    const effective = resolveFitModifier("responsive", applied, "cover");
    expect(applied.has("natural")).toBe(true);
    expect(effective).toBe("responsive");
  });

  it("adds 'fit' for fit='original'", () => {
    const applied = new Set<string>();
    resolveFitModifier("original", applied, "cover");
    expect(applied.has("fit")).toBe(true);
    expect(applied.has("natural")).toBe(false);
  });

  it("adds no modifier for fit='cover'", () => {
    const applied = new Set<string>();
    resolveFitModifier("cover", applied, "responsive");
    expect(applied.size).toBe(0);
  });

  it("falls back to the given default when fit is unset and no explicit fit modifier is already applied", () => {
    const applied = new Set<string>();
    const effective = resolveFitModifier(undefined, applied, "responsive");
    expect(applied.has("natural")).toBe(true);
    expect(effective).toBe("responsive");
  });

  it("does not override an already-applied explicit 'fit'/'natural' modifiers token with the default", () => {
    const applied = new Set(["fit"]);
    const effective = resolveFitModifier(undefined, applied, "responsive");
    expect(applied.has("fit")).toBe(true);
    expect(applied.has("natural")).toBe(false);
    expect(effective).toBeUndefined();
  });

  it("accepts the legacy pre-rename values, both aliased to 'natural'", () => {
    const naturalApplied = new Set<string>();
    resolveFitModifier("natural", naturalApplied, "cover");
    expect(naturalApplied.has("natural")).toBe(true);

    const legacyFitApplied = new Set<string>();
    resolveFitModifier("fit", legacyFitApplied, "cover");
    expect(legacyFitApplied.has("natural")).toBe(true);
    expect(legacyFitApplied.has("fit")).toBe(false);
  });
});
