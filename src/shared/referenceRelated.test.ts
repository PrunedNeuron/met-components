import { describe, expect, it } from "vitest";
import { exportReference } from "./referenceExport";
import { exportableMetadata } from "./referenceMetadata";
import { referencePipeline } from "./referencePipeline";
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

  const data = "data\tData\thttps://example.org/c";
  const code = "code\tCode\thttps://example.org/c";
  it("preserves roles across sources and writes the destination once in RIS", () => {
    const both = `${code}\n${data}`;
    const merged = mergeRelated(data, code);
    expect(merged).toEqual({ related: both, conflicts: [] });
    expect(mergeRelated(undefined, both)).toEqual(merged);
    expect(mergeRelated(both, undefined)).toEqual(merged);
    expect(
      exportReference({ id: "x", related: merged.related }, "ris").match(
        /^UR .*$/gmu,
      ),
    ).toEqual(["UR  - https://example.org/c"]);
  });

  it.each(["manual", "enhanced", "generated"] as const)(
    "exports only trusted resources in %s mode",
    (contentSource) => {
      const url = "https://example.org/c";
      const result = referencePipeline(
        {
          id: "x",
          "related-url": "https://example.org/data",
          "related-role": "data",
        },
        [
          {
            text: "Smith, J., 2024: Radar observations, Journal of Climate, 12, 100-110, ",
          },
          {
            text: "https://doi.org/10.1234/abc",
            href: "https://doi.org/10.1234/abc",
          },
          { text: ". Code: " },
          { text: url, href: url },
          { text: "." },
        ],
        { contentSource, extract: "auto" },
      );
      expect(result.decision.content).toBe(contentSource);
      expect(result.record.provenance?.related).toBe("mixed");
      expect(result.record.related).toContain(code);
      const ris = exportReference(
        exportableMetadata(result.record, result.decision.content),
        "ris",
      );
      expect(ris).toContain("UR  - https://example.org/data");
      expect(ris.includes(`UR  - ${url}`)).toBe(contentSource === "generated");
    },
  );

  it.each([true, false])(
    "deduplicates within one source and flags conflicting labels (explicit %s)",
    (explicit) => {
      const duplicate = `${data}\n${data.replace("example.org", "EXAMPLE.org:443")}`;
      const merge = (links: string) =>
        mergeRelated(
          explicit ? links : undefined,
          explicit ? undefined : links,
        );
      expect(merge(duplicate)).toEqual({ related: data, conflicts: [] });
      expect(merge(`${duplicate}\n${data.replace("Data", "Raw")}`)).toEqual({
        related: data,
        conflicts: ["https://example.org/c"],
      });
    },
  );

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
