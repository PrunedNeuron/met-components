import { describe, expect, it } from "vitest";
import fixtures from "../../tests/fixtures/bibliography/extract.json";
import { extractReference, trimIdentifier } from "./referenceExtract";

it("stays fast on adversarial capitalised runs", () => {
  const start = performance.now();
  extractReference(
    `Smith, J., 2020: A study. A${" AB".repeat(200)} 1, 3(2), 1-5.`,
  );
  expect(performance.now() - start).toBeLessThan(100);
});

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
    expect(
      trimIdentifier("10.1175/1520-0426(1990)007<0197:FAMMAT>2.0.CO;2."),
    ).toBe("10.1175/1520-0426(1990)007<0197:FAMMAT>2.0.CO;2");
    expect(trimIdentifier("10.1000/abc).")).toBe("10.1000/abc");
  });
});
