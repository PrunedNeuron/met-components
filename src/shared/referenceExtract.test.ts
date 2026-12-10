import { describe, expect, it } from "vitest";
import fixtures from "../../tests/fixtures/bibliography/extract.json";
import { extractReference, trimIdentifier } from "./referenceExtract";

describe("extractReference (shared fixtures, mirrored by bibextract.php)", () => {
  for (const fixture of fixtures.cases) {
    it(fixture.name, () => {
      const result = extractReference(fixture.input);
      expect(result.fields).toEqual(fixture.fields);
      expect(result.issues).toEqual(fixture.issues);
    });
  }
});

describe("trimIdentifier", () => {
  it("keeps balanced DOI punctuation and drops sentence punctuation", () => {
    expect(trimIdentifier("10.1175/1520-0426(1990)007<0197:FAMMAT>2.0.CO;2.")).toBe(
      "10.1175/1520-0426(1990)007<0197:FAMMAT>2.0.CO;2",
    );
    expect(trimIdentifier("10.1000/abc).")).toBe("10.1000/abc");
  });
});
