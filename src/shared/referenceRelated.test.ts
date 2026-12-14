import { describe, expect, it } from "vitest";
import { mergeRelated, relatedKey } from "./referenceRelated";

describe("related resources", () => {
  it.each([
    ["https://EXAMPLE.org/data", "https://example.org/data"],
    ["https://example.org:443/data", "https://example.org/data"],
    ["HTTP://example.org:80/data", "http://example.org/data"],
    ["https://example.org", "https://example.org/"],
    ["https://doi.org/10.1/ABC", "https://dx.doi.org/10.1/abc"],
    ["http://doi.org/10.1/abc", "https://doi.org/10.1/abc"],
    ["https://doi.org/10.1/a%2Fb", "https://doi.org/10.1/a/b"],
  ])("%s and %s are one destination", (a, b) => {
    expect(relatedKey(a)).toBe(relatedKey(b));
  });

  it.each([
    ["https://example.org/files#raw", "https://example.org/files#processed"],
    ["https://example.org/files", "https://example.org/files#raw"],
    ["https://example.org?id=A", "https://example.org?id=a"],
    ["https://example.org/files", "https://example.org/files/"],
    ["https://example.org/Data", "https://example.org/data"],
    ["http://example.org/data", "https://example.org/data"],
    ["https://example.org:8443/data", "https://example.org/data"],
    ["https://doi.org/10.1/abc", "https://doi.org/10.1/abd"],
    ["https://doi.org/10.1/abc", "https://doi.org/10.1/abc#x"],
  ])("%s and %s are distinct destinations", (a, b) => {
    expect(relatedKey(a)).not.toBe(relatedKey(b));
  });

  it("never moves a label to another fragment of the same page", () => {
    expect(
      mergeRelated(
        "data\tProcessed\thttps://example.org/files#processed",
        "data\tData\thttps://example.org/files#raw",
      ),
    ).toEqual({
      related:
        "data\tData\thttps://example.org/files#raw\ndata\tProcessed\thttps://example.org/files#processed",
      conflicts: [],
    });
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
