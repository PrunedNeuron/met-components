import { describe, expect, it } from "vitest";
import { referenceToBibtex } from "./referenceExport";
import {
  buildCitationParts,
  citationPartsText,
  type DoiStyle,
  decideReferenceContent,
  deriveAuthorShort,
  doiUrl,
  formatAuthors,
  formatCitation,
  formatReferenceFallback,
  GENERATED_REFERENCE_ATTRIBUTE,
  joinAuthors,
  normalizeDoi,
  readReferenceMetadata,
  referenceAuthoredBodyText,
  referenceSegments,
  resolveDoiStyle,
  showReferenceBranch,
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
      "title = {{50\\% snow \\& ice: a \\#1 model\\_v2 review \\textasciitilde{} addendum \\textasciicircum{}2}}",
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
      "title = {{C:\\textbackslash{}path \\& \\{braced\\} value}}",
    );
  });

  it("generates a readable metadata fallback without fake fields", () => {
    const fallback = formatReferenceFallback(metadata);
    expect(fallback).toContain("Snow microphysical processes");
    expect(fallback).toContain("26(4)");
    expect(fallback).toContain(`https://doi.org/${metadata.doi}`);
  });
});

describe("reference presentation", () => {
  const chen = "Chen, J.-Y.; Trömel, S.; Ryzhkov, A.; Simmer, C.";

  it("formats the requested author orders without changing metadata order", () => {
    expect(formatAuthors(chen, "meteo")).toBe(
      "Chen, J.-Y., S. Trömel, A. Ryzhkov, and C. Simmer",
    );
    expect(formatAuthors(chen, "surname-first")).toBe(
      "Chen, J.-Y., Trömel, S., Ryzhkov, A., and Simmer, C.",
    );
    expect(formatAuthors(chen, "initials-first")).toBe(
      "J.-Y. Chen, S. Trömel, A. Ryzhkov, and C. Simmer",
    );
    expect(formatAuthors(chen, "full-name")).toBe(
      "J.-Y. Chen, S. Trömel, A. Ryzhkov, and C. Simmer",
    );

    const compact = "Grabowski, W.W.; Morrison, H.";
    expect(formatAuthors(compact, "meteo")).toBe(
      "Grabowski, W.W. and H. Morrison",
    );
    expect(formatAuthors(compact, "surname-first")).toBe(
      "Grabowski, W.W. and Morrison, H.",
    );
    expect(formatAuthors(compact, "initials-first")).toBe(
      "W.W. Grabowski and H. Morrison",
    );
    expect(formatAuthors(compact, "full-name")).toBe(
      "W.W. Grabowski and H. Morrison",
    );
  });

  it("puts the chosen conjunction before the last author, with the serial comma", () => {
    const five =
      "Seifert, Axel; Jakub, F.; Siewert, C.; von Terzi, L.; Kneifel, S.";
    expect(formatAuthors(five, "meteo")).toBe(
      "Seifert, A., F. Jakub, C. Siewert, L. von Terzi, and S. Kneifel",
    );
    expect(formatAuthors(five, "meteo", "ampersand")).toBe(
      "Seifert, A., F. Jakub, C. Siewert, L. von Terzi, & S. Kneifel",
    );
    expect(formatAuthors(five, "meteo", "none")).toBe(
      "Seifert, A., F. Jakub, C. Siewert, L. von Terzi, S. Kneifel",
    );
    expect(formatAuthors("Kneifel, S.", "meteo")).toBe("Kneifel, S.");
    expect(
      formatAuthors("Seifert, A.; Kneifel, S.", "meteo", "ampersand"),
    ).toBe("Seifert, A. & S. Kneifel");
    expect(joinAuthors(["A", "B", "C"], "and")).toBe("A, B, and C");
  });

  it("handles full names, hyphens, particles, suffixes, Unicode, and organizations", () => {
    const names =
      "van der Waals, María-José Anne; O’Neill-Smith, Élodie, Jr.; World Meteorological Organization";
    expect(formatAuthors(names, "meteo")).toBe(
      "van der Waals, M.-J. A., É. O’Neill-Smith, Jr., and World Meteorological Organization",
    );
    expect(formatAuthors(names, "full-name")).toBe(
      "María-José Anne van der Waals, Élodie O’Neill-Smith, Jr., and World Meteorological Organization",
    );
    expect(formatAuthors("Grabowski, W. W.", "meteo")).toBe("Grabowski, W. W.");
    expect(formatAuthors(undefined, "meteo")).toBeUndefined();
  });

  it("prints the DOI in each doi-style, always linking doi.org", () => {
    const href = "https://doi.org/10.1175/JHM-D-20-0299.1";
    const base = { id: "x", year: "2021", doi: "10.1175/JHM-D-20-0299.1" };
    const link = (doiStyle: DoiStyle) =>
      referenceSegments(base, { doiStyle }).find((s) => s.kind === "link");
    expect(link("url")).toEqual({ kind: "link", value: href, href });
    expect(link("doi")?.value).toBe("doi:10.1175/JHM-D-20-0299.1");
    expect(link("identifier")?.value).toBe("10.1175/JHM-D-20-0299.1");
    expect(link("link")?.value).toBe("DOI");
    expect(link("none")).toBeUndefined();
    expect(
      formatReferenceFallback(base, "meteo", "and", { doiStyle: "label" }),
    ).toBe("2021, DOI: 10.1175/JHM-D-20-0299.1.");
    expect(resolveDoiStyle("bogus")).toBe("url");
  });

  it("renders the requested complete entry and one terminal period", () => {
    expect(
      formatReferenceFallback({
        id: "chen2021",
        authors: chen,
        year: "2021",
        title:
          "Assessing the benefits of specific attenuation for quantitative precipitation estimation with a C-band radar network",
        containerTitle: "Journal of Hydrometeorology",
        volume: "22",
        issue: "10",
        pages: "2617-2631",
        doi: "10.1175/JHM-D-20-0299.1",
      }),
    ).toBe(
      "Chen, J.-Y., S. Trömel, A. Ryzhkov, and C. Simmer, 2021: Assessing the benefits of specific attenuation for quantitative precipitation estimation with a C-band radar network, Journal of Hydrometeorology, 22(10), 2617-2631, https://doi.org/10.1175/JHM-D-20-0299.1.",
    );
    expect(
      formatReferenceFallback({ id: "x", title: "Acronyms and C-band." }),
    ).toBe("Acronyms and C-band.");
  });

  it("resolves unavailable sources and ignores server-generated nodes as authored text", () => {
    // The content table (decideReferenceContent): see the F1 matrix in
    // the Reference docs and tests/fixtures/bibliography/content.json.
    const complete = {
      id: "x",
      authors: "Doe, J.",
      year: "2020",
      title: "A title",
      containerTitle: "A Journal",
      volume: "1",
    };
    const analysed = { ...complete, analysis: { residual: [], spans: [] } };
    const p = (contentSource: "auto" | "manual" | "generated") => ({
      contentSource,
    });
    expect(
      decideReferenceContent({ id: "x", title: "A title" }, p("manual"), false)
        .content,
    ).toBe("generated");
    expect(
      decideReferenceContent({ id: "x" }, p("generated"), false).content,
    ).toBe("empty");
    expect(decideReferenceContent(analysed, p("manual"), true).content).toBe(
      "manual",
    );
    expect(decideReferenceContent(analysed, p("auto"), true).content).toBe(
      "generated",
    );
    expect(decideReferenceContent(analysed, p("generated"), true).content).toBe(
      "generated",
    );
    expect(decideReferenceContent(complete, p("auto"), true)).toEqual({
      content: "manual",
      blockers: ["not-analysed"],
    });
    // generated, body not analysed: trusted explicit metadata only when it
    // meets the type's required profile - never a truncated entry.
    expect(decideReferenceContent(complete, p("generated"), true).content).toBe(
      "generated",
    );
    expect(
      decideReferenceContent(
        { id: "x", authors: "Doe, J.", year: "2020" },
        p("generated"),
        true,
      ),
    ).toEqual({
      content: "manual",
      blockers: ["missing:title", "missing:containerTitle|doi|url|publisher"],
    });
    const leftover = {
      ...complete,
      analysis: { residual: ["Some note"], spans: [] },
    };
    // The fields form an entry: it is constructed, the note is carried
    // into it as written - a note, never a reason to keep the body.
    expect(decideReferenceContent(leftover, p("generated"), true)).toEqual({
      content: "generated",
      blockers: [],
      notes: ["residual:Some note"],
    });
    expect(decideReferenceContent(leftover, p("auto"), true)).toEqual({
      content: "generated",
      blockers: [],
      notes: ["residual:Some note"],
    });
    expect(formatReferenceFallback(leftover)).toMatch(/ Some note\.$/u);
    const doiOnly = { id: "x", doi: "10.1/x" };
    expect(formatReferenceFallback(doiOnly)).not.toBe("");
    expect(
      decideReferenceContent(
        doiOnly,
        { contentSource: "auto", doiStyle: "none" },
        false,
      ).content,
    ).toBe("empty");
    expect(formatReferenceFallback({ id: "x", issue: "10" })).toBe("");
    expect(
      formatReferenceFallback({ id: "x", url: "javascript:alert(1)" }),
    ).toBe("");

    const element = document.createElement("met-reference");
    element.innerHTML = `<p>Authored <em>text</em>.</p><p ${GENERATED_REFERENCE_ATTRIBUTE}>Generated text.</p>`;
    expect(referenceAuthoredBodyText(element)).toBe("Authored text.");
    expect(readReferenceMetadata(element).bodyText).toBe("Authored text.");
    element.querySelector("p")?.remove();
    expect(referenceAuthoredBodyText(element)).toBeUndefined();
    element.replaceChildren(document.createComment("editor note"));
    expect(referenceAuthoredBodyText(element)).toBeUndefined();
    expect(readReferenceMetadata(element).bodyText).toBeUndefined();
  });
});

const grabowski2014 = { id: "g14", authors: "Grabowski, W. W.", year: "2014" };
const grabowski2015 = { id: "g15", authors: "Grabowski, W. W.", year: "2015" };
const grabowskiMorrison = {
  id: "gm16",
  authors: "Grabowski, W. W.; Morrison, H.",
  year: "2016",
};
const frech = {
  id: "frech",
  authors: "Frech, M.; Hagen, M.; Mammen, T.",
  year: "2017",
};

describe("author-short derivation", () => {
  it("follows the one / two / et al. convention", () => {
    expect(deriveAuthorShort("Grabowski, W. W.")).toBe("Grabowski");
    expect(deriveAuthorShort("Kneifel, S.; Moisseev, D.")).toBe(
      "Kneifel and Moisseev",
    );
    expect(deriveAuthorShort(frech.authors)).toBe("Frech et al.");
    expect(deriveAuthorShort(undefined)).toBeUndefined();
  });

  it("is used only when author-short is missing", () => {
    expect(formatCitation([frech], "parenthetical")).toBe(
      "(Frech et al., 2017)",
    );
    expect(
      formatCitation([{ ...frech, authorShort: "FHM" }], "parenthetical"),
    ).toBe("(FHM, 2017)");
  });
});

describe("multi-reference citations (author-year)", () => {
  const refs = [grabowski2014, grabowski2015, grabowskiMorrison];

  it("groups same-author years and separates groups with semicolons", () => {
    expect(formatCitation(refs, "parenthetical")).toBe(
      "(Grabowski, 2014, 2015; Grabowski and Morrison, 2016)",
    );
    expect(formatCitation(refs, "bare")).toBe(
      "Grabowski, 2014, 2015; Grabowski and Morrison, 2016",
    );
    expect(formatCitation(refs, "narrative")).toBe(
      "Grabowski (2014, 2015) and Grabowski and Morrison (2016)",
    );
    expect(formatCitation(refs, "year")).toBe("(2014, 2015; 2016)");
    expect(formatCitation(refs, "author")).toBe(
      "Grabowski and Grabowski and Morrison",
    );
  });

  it("can opt out of grouping", () => {
    expect(formatCitation(refs, "parenthetical", { collapse: false })).toBe(
      "(Grabowski, 2014; Grabowski, 2015; Grabowski and Morrison, 2016)",
    );
  });

  it("links every item to its own entry", () => {
    const parts = buildCitationParts(refs, { mode: "parenthetical" });
    expect(
      parts
        .filter((part) => part.kind === "link")
        .map((part) => part.kind === "link" && part.target),
    ).toEqual(["g14", "g15", "gm16"]);
    expect(citationPartsText(parts)).toBe(
      "(Grabowski, 2014, 2015; Grabowski and Morrison, 2016)",
    );
  });

  it("supports CSL-style prefixes and locators", () => {
    expect(
      formatCitation([frech], "parenthetical", {
        prefix: "see",
        suffix: "p. 12",
      }),
    ).toBe("(see Frech et al., 2017, p. 12)");
    expect(formatCitation([frech], "narrative", { suffix: "Fig. 3" })).toBe(
      "Frech et al. (2017, Fig. 3)",
    );
    expect(
      formatCitation([frech], "parenthetical", { suffix: "; and refs." }),
    ).toBe("(Frech et al., 2017; and refs.)");
  });

  it("keeps a single citation as one link carrying the whole label", () => {
    expect(buildCitationParts([frech], { mode: "parenthetical" })).toEqual([
      { kind: "link", value: "(Frech et al., 2017)", target: "frech" },
    ]);
  });
});

describe("numeric citations", () => {
  const numbers: Record<string, number> = { a: 1, b: 2, c: 3, d: 5, e: 6 };
  const numberOf = (id: string) => numbers[id];
  const ids = (...list: string[]) =>
    list.map((id) => ({ id, authorShort: "X", year: "2020" }));

  it("author-only citations keep authors from another bibliography", () => {
    expect(
      formatCitation(
        [
          { id: "a", authorShort: "Smith", year: "2020" },
          { id: "f", authorShort: "Doe", year: "2021" },
        ],
        "author",
        { style: "numeric", numberOf, isForeign: (id) => id === "f" },
      ),
    ).toBe("Smith and Doe");
  });

  it("compresses runs of three or more into ranges", () => {
    expect(
      formatCitation(ids("c", "a", "b", "d"), "parenthetical", {
        style: "numeric",
        numberOf,
      }),
    ).toBe("[1\u20133, 5]");
    expect(
      formatCitation(ids("d", "e"), "parenthetical", {
        style: "numeric",
        numberOf,
      }),
    ).toBe("[5, 6]");
  });

  it("keeps the cited order without collapsing, and marks unresolved items", () => {
    expect(
      formatCitation(ids("c", "a", "zz"), "parenthetical", {
        style: "numeric",
        numberOf,
        collapse: false,
      }),
    ).toBe("[3, 1, ?]");
  });

  it("puts the author before the number in narrative mode", () => {
    expect(
      formatCitation([{ ...frech, id: "a" }], "narrative", {
        style: "numeric",
        numberOf,
      }),
    ).toBe("Frech et al. [1]");
  });

  it("superscript style drops the brackets", () => {
    expect(
      formatCitation(ids("a", "b", "c"), "parenthetical", {
        style: "superscript",
        numberOf,
      }),
    ).toBe("1\u20133");
  });
});

describe("doiUrl", () => {
  it("percent-encodes characters that would break the link", () => {
    expect(doiUrl("10.1000/a#b?c d")).toBe(
      "https://doi.org/10.1000/a%23b%3Fc%20d",
    );
    expect(doiUrl("10.5194/amt-15-7315-2022")).toBe(
      "https://doi.org/10.5194/amt-15-7315-2022",
    );
  });
});

describe("review fixes", () => {
  it("never merges different author teams that abbreviate alike", () => {
    const a = {
      id: "a",
      authors: "Smith, A.; Jones, B.; Lee, C.",
      year: "2020",
    };
    const b = {
      id: "b",
      authors: "Smith, D.; Brown, E.; White, F.",
      year: "2021",
    };
    const c = {
      id: "c",
      authors: "Smith, A.; Jones, B.; Lee, C.",
      year: "2022",
    };
    expect(formatCitation([a, b, c], "parenthetical")).toBe(
      "(Smith et al., 2020, 2022; Smith et al., 2021)",
    );
  });

  it("keeps the year when a narrative citation has no author metadata", () => {
    expect(
      formatCitation(
        [{ id: "report-2024", year: "2024", yearSuffix: "b" }],
        "narrative",
      ),
    ).toBe("2024b");
  });

  it("raises only the numbers of a narrative superscript citation", () => {
    const parts = buildCitationParts([{ ...frech, id: "a" }], {
      mode: "narrative",
      style: "superscript",
      prefix: "see",
      numberOf: () => 1,
    });
    expect(
      parts.filter((part) => !part.superscript).map((p) => p.value),
    ).toEqual(["Frech et al."]);
    expect(
      parts
        .filter((part) => part.superscript)
        .map((p) => p.value)
        .join(""),
    ).toBe("see 1");
  });
});

describe("showReferenceBranch", () => {
  it("a body replaced while the generated entry shows supersedes the parked one", () => {
    const element = document.createElement("met-reference");
    element.innerHTML = "<p>Old reference</p>";
    showReferenceBranch(element, "generated");
    element.innerHTML = "<p>Updated reference</p>";
    showReferenceBranch(element, "generated");
    expect(readReferenceMetadata(element).bodyText).toBe("Updated reference");
    showReferenceBranch(element, "manual");
    expect(element.textContent).toBe("Updated reference");
  });
});
