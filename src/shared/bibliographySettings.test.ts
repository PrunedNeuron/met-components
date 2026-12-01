import { describe, expect, it } from "vitest";
import {
  BIBLIOGRAPHY_DATASET_ATTRIBUTES,
  resolveActions,
  resolveDividers,
  resolveMarker,
} from "./bibliographySettings";

describe("bibliography settings", () => {
  it("auto markers reproduce the pre-existing looks", () => {
    const base = { numbered: true, citationStyle: "author-year" as const };
    expect(resolveMarker({ ...base, variant: "legacy" })).toBe("disc");
    expect(resolveMarker({ ...base, variant: "plain" })).toBe("number");
    expect(resolveMarker({ ...base, variant: "plain", numbered: false })).toBe(
      "none",
    );
    expect(resolveMarker({ ...base, variant: "hanging" })).toBe("none");
  });

  it("numeric citation styles number their entries accordingly", () => {
    expect(
      resolveMarker({
        variant: "legacy",
        numbered: false,
        citationStyle: "numeric",
      }),
    ).toBe("bracket");
    expect(
      resolveMarker({
        variant: "plain",
        numbered: true,
        citationStyle: "superscript",
      }),
    ).toBe("number");
  });

  it("an explicit marker always wins", () => {
    expect(
      resolveMarker({
        marker: "square",
        variant: "plain",
        numbered: true,
        citationStyle: "numeric",
      }),
    ).toBe("square");
  });

  it("actions and dividers resolve per variant", () => {
    expect(resolveActions("auto", "legacy")).toBe("none");
    expect(resolveActions("auto", "plain")).toBe("show");
    expect(resolveActions("always", "legacy")).toBe("show");
    expect(resolveActions("hover", "cards")).toBe("hover");
    expect(resolveDividers("auto", "plain")).toBe("solid");
    expect(resolveDividers("auto", "legacy")).toBe("none");
    expect(resolveDividers("dashed", "legacy")).toBe("dashed");
  });

  it("exposes the observed attribute names", () => {
    expect(BIBLIOGRAPHY_DATASET_ATTRIBUTES).toContain(
      "data-met-bibliography-previews",
    );
    expect(BIBLIOGRAPHY_DATASET_ATTRIBUTES).toContain(
      "data-met-bibliography-citation-style",
    );
  });
});
