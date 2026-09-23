import { describe, expect, it } from "vitest";
import {
  formatCitation,
  formatReferenceFallback,
  normalizeDoi,
  readReferenceMetadata,
  referenceToBibtex,
} from "./referenceMetadata";

const metadata = {
  id: "ref-kotsche-2026",
  authorShort: "Kötsche et al.",
  year: "2026",
  authors: "Kötsche, A.; Maahn, M.",
  title: "Snow microphysical processes",
  containerTitle: "Atmospheric Chemistry and Physics",
  volume: "26",
  issue: "4",
  pages: "3277–3297",
  doi: "10.5194/acp-26-3277-2026",
  type: "article",
};

describe("ReferenceMetadata", () => {
  it("formats parenthetical, narrative, and bare citations", () => {
    expect(formatCitation([metadata], "parenthetical")).toBe(
      "(Kötsche et al., 2026)",
    );
    expect(formatCitation([metadata], "narrative")).toBe(
      "Kötsche et al. (2026)",
    );
    expect(formatCitation([metadata], "bare")).toBe("Kötsche et al., 2026");
  });

  it("supports a future multi-reference path without changing the formatter boundary", () => {
    expect(
      formatCitation(
        [metadata, { id: "second", authorShort: "Vogl et al.", year: "2024" }],
        "parenthetical",
      ),
    ).toBe("(Kötsche et al., 2026; Vogl et al., 2024)");
  });

  it("normalizes DOI URL/doi prefixes", () => {
    expect(normalizeDoi("https://doi.org/10.5194/acp-26-3277-2026")).toBe(
      metadata.doi,
    );
    expect(normalizeDoi("doi:10.5194/acp-26-3277-2026")).toBe(metadata.doi);
  });

  it("reads one normalized representation from a reference host", () => {
    const element = document.createElement("met-reference");
    element.id = metadata.id;
    element.setAttribute("author-short", metadata.authorShort);
    element.setAttribute("year", metadata.year);
    element.setAttribute("doi", `https://doi.org/${metadata.doi}`);
    element.innerHTML = "  Authored <strong>reference</strong> text.  ";
    expect(readReferenceMetadata(element)).toMatchObject({
      id: metadata.id,
      authorShort: metadata.authorShort,
      year: metadata.year,
      doi: metadata.doi,
      bodyText: "Authored reference text.",
    });
  });

  it("generates best-effort BibTeX and omits unavailable fields", () => {
    const bibtex = referenceToBibtex(metadata);
    expect(bibtex).toContain("@article{kotsche2026,");
    expect(bibtex).toContain("author = {Kötsche, A. and Maahn, M.}");
    expect(bibtex).toContain("journal = {Atmospheric Chemistry and Physics}");
    expect(bibtex).toContain("doi = {10.5194/acp-26-3277-2026}");
    expect(bibtex).not.toContain("url =");
    expect(bibtex.endsWith("}")).toBe(true);
  });

  it("defaults an unknown/missing type to @misc rather than guessing @article", () => {
    const { type: _omit, ...untyped } = metadata;
    expect(referenceToBibtex(untyped)).toContain("@misc{kotsche2026,");
    expect(referenceToBibtex({ ...metadata, type: "dataset" })).toContain(
      "@dataset{kotsche2026,",
    );
  });

  it("maps a known type's container title onto its correct BibTeX field", () => {
    const inproceedings = referenceToBibtex({
      ...metadata,
      type: "inproceedings",
    });
    expect(inproceedings).toContain(
      "booktitle = {Atmospheric Chemistry and Physics}",
    );
    expect(inproceedings).not.toContain("journal =");

    const misc = referenceToBibtex({ ...metadata, type: "misc" });
    expect(misc).not.toContain("journal =");
    expect(misc).not.toContain("booktitle =");
  });

  it("escapes every common TeX-special character, not just backslash and braces", () => {
    const bibtex = referenceToBibtex({
      ...metadata,
      title: "50% snow & ice: a #1 model_v2 review ~ addendum ^2",
    });
    expect(bibtex).toContain(
      "title = {50\\% snow \\& ice: a \\#1 model\\_v2 review \\textasciitilde{} addendum \\textasciicircum{}2}",
    );
  });

  it("escapes a literal backslash in a single pass, without re-escaping its own substitution's braces", () => {
    // A naive chain of .replaceAll() calls turns "\" into "\textbackslash{}"
    // first, then a later brace-escaping step would re-escape THOSE
    // braces too ("\textbackslash\{\}") - single-pass escaping must not.
    const bibtex = referenceToBibtex({
      ...metadata,
      title: "C:\\path & {braced} value",
    });
    expect(bibtex).toContain(
      "title = {C:\\textbackslash{}path \\& \\{braced\\} value}",
    );
  });

  it("generates a readable metadata fallback without fake fields", () => {
    const fallback = formatReferenceFallback(metadata);
    expect(fallback).toContain("Snow microphysical processes");
    expect(fallback).toContain("26(4)");
    expect(fallback).toContain(`https://doi.org/${metadata.doi}`);
  });
});
