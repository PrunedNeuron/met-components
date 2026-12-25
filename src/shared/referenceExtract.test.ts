import { describe, expect, it } from "vitest";
import fixtures from "../../tests/fixtures/bibliography/extract.json";
import profiles from "./bibliographyProfiles.json";
import rules from "./bibliographyRules.json";
import { trimIdentifier } from "./doi";
import { bodyFingerprint, buildBodyModel } from "./referenceBody";
import { extractReference, parseAuthorRun } from "./referenceExtract";

describe("extractReference (shared fixtures, mirrored by bibextract.php)", () => {
  for (const fixture of fixtures.cases) {
    it(fixture.name, () => {
      const result = extractReference(fixture.input);
      expect(result.fields).toEqual(fixture.fields);
      expect(result.issues).toEqual(fixture.issues);
      expect(result.residual).toEqual(fixture.residual);
      const { openingName: name, openingYear: year } = result.evidence;
      expect({ name, year }).toEqual({ ...fixture.opening });
    });
  }
});

describe("body model", () => {
  it("reads links and markup, not only text", () => {
    const body = buildBodyModel([
      { text: "Doe, J., 2020: A title, " },
      { text: "A Journal", kind: "i" },
      { text: ", 1, 2-3, " },
      { text: "https://doi.org/10.1000/x", href: "https://doi.org/10.1000/x" },
    ]);
    expect(body.spans).toEqual([{ start: 24, end: 33, kind: "i" }]);
    expect(body.links[0]?.href).toBe("https://doi.org/10.1000/x");
    const result = extractReference(body);
    expect(result.fields.containerTitle).toBe("A Journal");
    expect(result.fields.doi).toBe("10.1000/x");
  });

  it("takes a DOI from a link target whose label is not the DOI", () => {
    const body = buildBodyModel([
      { text: "Doe, J., 2020: A title, A Journal, 1, 2-3, " },
      { text: "link", href: "https://doi.org/10.1000/x" },
    ]);
    expect(extractReference(body).fields.doi).toBe("10.1000/x");
  });

  it("fingerprints text, link targets, markup and the rules version", () => {
    const base = [{ text: "Doe, J., 2020: A title." }];
    const a = bodyFingerprint(buildBodyModel(base), profiles.version);
    expect(bodyFingerprint(buildBodyModel(base), profiles.version)).toBe(a);
    expect(
      bodyFingerprint(buildBodyModel(base), profiles.version + 1),
    ).not.toBe(a);
    expect(
      bodyFingerprint(
        buildBodyModel([{ text: "Doe, J., 2020: A title.", kind: "i" }]),
        profiles.version,
      ),
    ).not.toBe(a);
    const link = (href: string) =>
      bodyFingerprint(
        buildBodyModel([{ text: "Doe, J., 2020: A title.", href }]),
        profiles.version,
      );
    expect(link("https://a.example")).not.toBe(link("https://b.example"));
    // Whitespace and Unicode normalisation do not change the fingerprint.
    expect(
      bodyFingerprint(
        buildBodyModel([{ text: "  Doe, J.,\n2020:  A title. " }]),
        profiles.version,
      ),
    ).toBe(a);
  });
});

describe("author runs", () => {
  it("abstains instead of choosing between two readings", () => {
    // Each of these is read one way only.
    expect(parseAuthorRun("Smith J, Doe A")).toEqual({
      names: ["Smith, J.", "Doe, A."],
      incomplete: false,
    });
    expect(parseAuthorRun("Chen, J.-Y., and S. Trömel")).toEqual({
      names: ["Chen, J.-Y.", "Trömel, S."],
      incomplete: false,
    });
    // "Seifert A, Blahak U" is a name list or a pair of inverted names.
    expect(
      parseAuthorRun("Seifert A, Blahak U, and colleagues"),
    ).toBeUndefined();
  });

  it("never stores an et al. list as complete", () => {
    expect(parseAuthorRun("Frech, M., et al.")).toEqual({
      names: ["Frech, M."],
      incomplete: true,
    });
  });
});

/**
 * Complexity is bounded by construction (bibliographyRules.json limits):
 * at most maxAnchors anchors, maxAuthorTokens author tokens with two
 * parses kept per position, and maxParts tail parts, so at most
 * maxParts^2/2 scored segmentations. These tests count work units
 * (`explain` steps), never wall-clock time.
 */
describe("bounded work", () => {
  const steps = (input: string) =>
    extractReference(input, { explain: true }).evidence.steps ?? 0;
  const { maxParts, maxAnchors, maxAuthorTokens } = rules.limits;
  const nameRules = 6;
  // Every author token tried against every rule for every anchor, plus
  // every (title, container) cut.
  const bound =
    maxAnchors * maxAuthorTokens * nameRules +
    (maxParts * (maxParts + 1)) / 2 +
    nameRules;

  const families: Record<string, (n: number) => string> = {
    "capitalised runs": (n) =>
      `Smith, J., 2020: A study. A${" AB".repeat(n)} 1, 3(2), 1-5.`,
    "comma floods": (n) => `Smith, J., 2020: Title${", x".repeat(n)}.`,
    "initials floods": (n) =>
      `${"A. ".repeat(n)}Smith, 2020: Title, J, 1, 2-3.`,
    "repeated year anchors": (n) =>
      `${"Smith, J., 2020: ".repeat(n)}Title, J, 1, 2-3.`,
    "author floods": (n) => `${"Smith, J., ".repeat(n)}2020: Title, J, 1, 2-3.`,
    "nested brackets": (n) =>
      `Smith, J., 2020: ${"(".repeat(n)}Title${")".repeat(n)}, J, 1.`,
  };
  for (const [name, make] of Object.entries(families)) {
    it(`${name} stay under the constructed bound at every length`, () => {
      for (const n of [4, 16, 64, 256]) {
        const input = make(n).slice(0, rules.limits.maxLength);
        expect(steps(input), `${name} x${n}`).toBeLessThanOrEqual(bound);
      }
    });
  }

  it("a realistic reference does a small fraction of that work", () => {
    expect(
      steps(
        "Chen, J.-Y., S. Trömel, A. Ryzhkov, C. Simmer, 2021: Assessing the benefits of specific attenuation for quantitative precipitation estimation with a C-band radar network, Journal of Hydrometeorology, 22(10), 2617-2631.",
      ),
    ).toBeLessThan(bound / 10);
  });
});

describe("trimIdentifier", () => {
  it("keeps balanced DOI punctuation and drops sentence punctuation", () => {
    expect(
      trimIdentifier("10.1175/1520-0426(1990)007<0197:FAMMAT>2.0.CO;2."),
    ).toBe("10.1175/1520-0426(1990)007<0197:FAMMAT>2.0.CO;2");
    expect(trimIdentifier("10.1000/abc).")).toBe("10.1000/abc");
  });
});
