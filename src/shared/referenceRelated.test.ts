import { describe, expect, it } from "vitest";
import { mergeRelated, relatedKey } from "./referenceRelated";

describe("related resources", () => {
  it("treats trivially different addresses as one destination", () => {
    expect(relatedKey("https://Example.org/data/")).toBe(
      relatedKey("http://example.org/data#top"),
    );
    expect(relatedKey("https://dx.doi.org/10.5281/z.1")).toBe(
      relatedKey("https://doi.org/10.5281/z.1"),
    );
    expect(relatedKey("https://example.org/Data")).not.toBe(
      relatedKey("https://example.org/data"),
    );
  });

  it("keeps the body's resources and the attribute's, one by one", () => {
    expect(
      mergeRelated(
        "data\tData\thttps://example.org/d",
        "code\tCode\thttps://example.org/c",
      ),
    ).toEqual({
      related:
        "code\tCode\thttps://example.org/c\ndata\tData\thttps://example.org/d",
      conflicts: [],
    });
  });

  it("reports two roles for one destination instead of choosing", () => {
    expect(
      mergeRelated(
        "data\tData\thttps://example.org/c",
        "code\tCode\thttps://example.org/c",
      ).conflicts,
    ).toEqual(["https://example.org/c"]);
  });

  it("lets a role-less attribute label a resource the body names", () => {
    expect(
      mergeRelated(
        "related\tArchive\thttps://example.org/c",
        "code\tCode\thttps://example.org/c",
      ),
    ).toEqual({
      related: "code\tArchive\thttps://example.org/c",
      conflicts: [],
    });
  });
});
