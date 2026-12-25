import { readFileSync } from "node:fs";
import { initSync, parse as parseBibtex } from "@retorquere/bibtex-parser";
import { beforeAll, describe, expect, it } from "vitest";
import { wikiPieces } from "../../tests/eval/corpusBody";
import archive from "../../tests/fixtures/bibliography/corpus.archive.json";
import fixtures from "../../tests/fixtures/bibliography/extract.json";
import { exportReference, referenceToBibtex } from "./referenceExport";
import type { ReferenceMetadata } from "./referenceMetadata";
import { referencePipeline } from "./referencePipeline";
import { resolveFields } from "./referenceResolve";

beforeAll(() => {
  // The parser is WASM; load it from disk instead of fetching it.
  initSync({
    module: readFileSync(
      `${process.cwd()}/node_modules/@retorquere/bibtex-parser/dist/bibtex_parser_bg.wasm`,
    ),
  });
});

/** Parsed as written: no sentence-casing of titles by the parser. */
const parse = (input: string) => parseBibtex(input, { english: [] });

const records: ReferenceMetadata[] = fixtures.cases
  .filter((fixture) => fixture.fields.title)
  .map((fixture, index) => ({
    id: `ref-${index}`,
    type: "article",
    ...fixture.fields,
  }));

describe("referenceToBibtex (validated by a real BibTeX parser)", () => {
  it.each(records.map((record) => [record.title, record] as const))(
    "%s",
    (_title, record) => {
      const result = parse(referenceToBibtex(record));
      expect(result.errors).toEqual([]);
      const [entry] = result.entries;
      expect(entry?.fields.title).toBe(record.title);
      if (record.doi) expect(entry?.fields.doi).toBe(record.doi);
      if (record.year) expect(entry?.fields.year).toBe(record.year);
      if (record.authors) {
        // An incomplete list ends in BibTeX's own "and others".
        expect(entry?.fields.author).toHaveLength(
          record.authors.split(";").filter((name) => name.trim() !== "…")
            .length + (record.authorsIncomplete ? 1 : 0),
        );
      }
    },
  );

  it("keeps TeX specials, DOI punctuation and institutions intact", () => {
    const result = parse(
      referenceToBibtex({
        id: "x",
        type: "techreport",
        authors: "{World Meteorological Organization}",
        title: "Radar & lidar: 100% {DSD} #1",
        containerTitle: "WMO Report",
        doi: "10.1175/1520-0426(1990)007<0197:FAMMAT>2.0.CO;2",
        year: "2020",
        yearSuffix: "b",
      }),
    );
    expect(result.errors).toEqual([]);
    const [entry] = result.entries;
    expect(entry?.fields.title).toBe("Radar & lidar: 100% {DSD} #1");
    expect(entry?.fields.author).toEqual([
      { name: "World Meteorological Organization" },
    ]);
    expect(entry?.fields.doi).toBe(
      "10.1175/1520-0426(1990)007<0197:FAMMAT>2.0.CO;2",
    );
    expect(entry?.fields.year).toBe("2020");
    expect(entry?.fields.institution).toEqual(["WMO Report"]);
  });
});

describe("RIS and CSL-JSON", () => {
  const record: ReferenceMetadata = {
    id: "ref-von-terzi",
    type: "article",
    authors: "von Terzi, L.; Dias Neto, J.",
    year: "2022",
    title: "Ice microphysics",
    containerTitle: "Atmospheric Chemistry and Physics",
    volume: "22",
    issue: "17",
    pages: "11795-11821",
    doi: "10.5194/acp-22-11795-2022",
  };

  it.each([
    ["article-journal", "article", "article-journal", "JOUR"],
    ["paper-conference", "inproceedings", "paper-conference", "CPAPER"],
    ["Chapter", "incollection", "chapter", "CHAP"],
    ["webpage", "online", "webpage", "ELEC"],
    ["preprint", "misc", "article", "UNPB"],
    ["unpublished", "unpublished", "manuscript", "UNPB"],
    ["inproceedings", "inproceedings", "paper-conference", "CPAPER"],
  ])("type %s exports as @%s, CSL %s and RIS %s", (type, bib, csl, ris) => {
    const typed = { ...record, type };
    expect(exportReference(typed, "bibtex")).toMatch(new RegExp(`^@${bib}\\{`));
    expect(JSON.parse(exportReference(typed, "csl"))[0].type).toBe(csl);
    expect(exportReference(typed, "ris")).toMatch(
      new RegExp(`^TY {2}- ${ris}\\r`),
    );
  });

  it("RIS uses one tag per line with a closing ER", () => {
    const lines = exportReference(record, "ris").trim().split(/\r?\n/);
    expect(lines[0]).toBe("TY  - JOUR");
    expect(lines).toContain("AU  - von Terzi, L.");
    expect(lines).toContain("SP  - 11795");
    expect(lines).toContain("EP  - 11821");
    expect(lines.at(-1)).toMatch(/^ER {2}-/);
  });

  it("CSL-JSON has structured names with particles and date-parts", () => {
    const [item] = JSON.parse(exportReference(record, "csl"));
    expect(item.type).toBe("article-journal");
    expect(item.author[0]).toMatchObject({
      family: "Terzi",
      given: "L.",
      "non-dropping-particle": "von",
    });
    expect(item.issued).toEqual({ "date-parts": [[2022]] });
    expect(item.DOI).toBe(record.doi);
  });
});

describe("exports agree with the resolved citation year", () => {
  it("an explicit year correction drops a contradicting extracted date", () => {
    const resolved = resolveFields({ id: "r", year: "2021" }, {
      fields: {
        authors: "Smith, J.",
        year: "2019",
        date: "2019-05-02",
        title: "Rain",
      },
      issues: [],
      residual: [],
      evidence: {},
    } as unknown as Parameters<typeof resolveFields>[1]) as ReferenceMetadata;
    expect(resolved.date).toBeUndefined();
    const csl = JSON.parse(exportReference(resolved, "csl"))[0];
    expect(csl.issued["date-parts"][0][0]).toBe(2021);
    expect(exportReference(resolved, "bibtex")).toContain("2021");
    expect(exportReference(resolved, "bibtex")).not.toContain("2019");
  });
});

describe("event and degree fields in exports", () => {
  const talk: ReferenceMetadata = {
    id: "chen-ems",
    authors: "Chen, J.-Y.",
    year: "2022",
    title: "A radar-based QPE algorithm",
    containerTitle: "EMS Annual Meeting",
    eventDate: "4–9 September 2022",
    eventPlace: "Bonn, Germany",
    presentation: "oral presentation",
    type: "inproceedings",
  };
  it("writes where a contribution was given", () => {
    expect(referenceToBibtex(talk)).toMatch(/venue = \{Bonn, Germany\}/u);
    const csl = JSON.parse(exportReference(talk, "csl"))[0];
    expect(csl["event-place"]).toBe("Bonn, Germany");
    expect(csl.genre).toBe("oral presentation");
    const ris = exportReference(talk, "ris");
    expect(ris).toMatch(/^CY {2}- Bonn, Germany$/mu);
    expect(ris).toMatch(/^M3 {2}- oral presentation$/mu);
  });
  it("writes a dataset's version", () => {
    const dataset: ReferenceMetadata = {
      id: "doe-2022",
      authors: "Doe, J.",
      year: "2022",
      title: "Cloud mask",
      containerTitle: "PANGAEA",
      version: "2.0",
      processingLevel: "L1B",
      type: "dataset",
    };
    expect(referenceToBibtex(dataset)).toMatch(/version = \{2\.0\}/u);
    expect(exportReference(dataset, "ris")).toMatch(/^ET {2}- 2\.0$/mu);
    expect(JSON.parse(exportReference(dataset, "csl"))[0].version).toBe("2.0");
  });
  it("lists related addresses as further RIS links", () => {
    const ris = exportReference(
      {
        id: "doe-2023",
        title: "Snowfall retrievals",
        doi: "10.1175/x",
        related: "data\tData\thttps://doi.org/10.5281/zenodo.1",
      },
      "ris",
    );
    expect(ris).toMatch(/^UR {2}- https:\/\/doi\.org\/10\.5281\/zenodo\.1$/mu);
  });
  // The real PROM records, as the extractor reads them (theses.txt).
  const university = "Ludwig-Maximilians-University of Munich";
  it.each([
    ["Ockenfuss, P.", "2026", "10.5282/edoc.37599", "ockenfuss2026"],
    ["Köcher, G.", "2023", "10.5282/edoc.32170", "kocher2023"],
  ] as const)(
    "exports the actual dissertation by %s",
    (author, year, doi, key) => {
      const source = archive.entries.find(
        (entry) => entry.page === "theses.txt" && entry.markup.includes(doi),
      );
      if (!source) throw new Error(`Missing archive thesis ${doi}`);
      const { record, decision } = referencePipeline(
        { id: key },
        wikiPieces(source.markup),
        { contentSource: "auto", extract: "auto" },
      );
      expect(decision.content).toBe("generated");
      const title = source.markup
        .split(`${year}: `)[1]
        ?.split(". Dissertation,")[0];
      expect(exportReference(record, "bibtex")).toBe(
        [
          `@phdthesis{${key},`,
          `  author = {${author}},`,
          `  title = {{${title}}},`,
          `  school = {${university}},`,
          `  year = {${year}},`,
          "  type = {Dissertation},",
          `  doi = {${doi}},`,
          "}",
        ].join("\n"),
      );
      expect(exportReference(record, "ris")).toBe(
        [
          "TY  - THES",
          `AU  - ${author}`,
          `TI  - ${title}`,
          `PY  - ${year}`,
          `PB  - ${university}`,
          "M3  - Dissertation",
          `DO  - ${doi}`,
          "ER  - ",
          "",
        ].join("\r\n"),
      );
      const [item] = JSON.parse(exportReference(record, "csl"));
      expect(item).toMatchObject({
        type: "thesis",
        title,
        publisher: university,
        genre: "Dissertation",
        DOI: doi,
        issued: { "date-parts": [[Number(year)]] },
      });
      expect(item).not.toHaveProperty("container-title");
    },
  );
  it("keeps a thesis's container when it also names a university", () => {
    const bib = exportReference(
      {
        id: "x",
        type: "thesis",
        publisher: university,
        containerTitle: "Faculty of Physics series",
      },
      "bibtex",
    );
    expect(bib).toContain("school = {Ludwig-Maximilians-University of Munich}");
    expect(bib).toContain("howpublished = {Faculty of Physics series}");
  });
  it.each([
    ["mastersthesis", undefined],
    ["thesis", "University of Bonn"],
  ] as const)(
    "exports a %s institution once with a container fallback",
    (type, publisher) => {
      const record = {
        id: "x",
        type,
        publisher,
        containerTitle: "University of Bonn",
        genre: "Degree wording",
      };
      const bib = exportReference(record, "bibtex");
      expect(bib).toContain("school = {University of Bonn}");
      expect(bib).toContain("type = {Degree wording}");
      expect(bib.match(/University of Bonn/gu)).toHaveLength(1);
      expect(exportReference(record, "ris")).toBe(
        "TY  - THES\r\nPB  - University of Bonn\r\nM3  - Degree wording\r\nER  - \r\n",
      );
      const [item] = JSON.parse(exportReference(record, "csl"));
      expect(item).toMatchObject({
        type: "thesis",
        publisher: "University of Bonn",
        genre: "Degree wording",
      });
      expect(item).not.toHaveProperty("container-title");
    },
  );
  // Real PROM conference records, as the extractor reads them.
  const mendrok: ReferenceMetadata = {
    id: "mendrok-2021",
    authors: "Mendrok, J.; Blahak, U.",
    year: "2021",
    title:
      "Recent developments in the radar forward operator EMVORADO: Polarimetric upgrade and technical changes",
    containerTitle: "23rd COSMO General Meeting",
    eventDate: "6 September 2021",
    eventPlace: "online",
    presentation: "oral presentation",
    type: "inproceedings",
  };
  const erad: ReferenceMetadata = {
    id: "muhlbauer-2026",
    authors: "Mühlbauer, K.",
    year: "2026",
    title: "Open Source Software Tools for Radar Data Processing",
    containerTitle:
      "13th European Conference on Radar in Meteorology and Hydrology (ERAD 2026)",
    eventDate: "24 – 28 August 2026",
    type: "inproceedings",
  };
  it("exports an event's date as the event's, never as the publication date", () => {
    const bib = exportReference(mendrok, "bibtex");
    expect(bib).toContain("booktitle = {23rd COSMO General Meeting}");
    expect(bib).toContain("year = {2021}");
    expect(bib).toContain("eventdate = {2021-09-06}");
    expect(bib).toContain("venue = {online}");
    expect(bib).toContain("note = {oral presentation}");
    expect(exportReference(erad, "bibtex")).toContain(
      "eventdate = {2026-08-24/2026-08-28}",
    );
    const csl = JSON.parse(exportReference(erad, "csl"))[0];
    expect(csl["event-date"]).toEqual({
      "date-parts": [
        [2026, 8, 24],
        [2026, 8, 28],
      ],
    });
    expect(csl.issued).toEqual({ "date-parts": [[2026]] });
    expect(csl["container-title"]).toBe(erad.containerTitle);
    const ris = exportReference(mendrok, "ris");
    expect(ris).toContain("PY  - 2021");
    expect(ris).toContain("N1  - Event date: 6 September 2021");
    expect(ris).toContain("CY  - online");
    expect(ris).toContain("M3  - oral presentation");
    expect(ris).not.toContain("DA  -");
  });
  it("keeps an event date it cannot read as written", () => {
    const odd = {
      ...erad,
      genre: "Conference paper",
      presentation: "Poster",
      eventDate: "28 December 2025 – 2 January 2026",
    };
    const bib = exportReference(odd, "bibtex");
    expect(bib).not.toContain("eventdate");
    expect(bib).toContain(
      "note = {Poster. Event date: 28 December 2025 – 2 January 2026}",
    );
    const csl = JSON.parse(exportReference(odd, "csl"))[0];
    expect(csl.genre).toBe("Conference paper");
    expect(csl.note).toBe("Poster");
    expect(csl["event-date"]).toEqual({
      literal: "28 December 2025 – 2 January 2026",
    });
    expect(csl.issued).toEqual({ "date-parts": [[2026]] });
  });
  it("exports a dataset's processing level as a note", () => {
    const level: ReferenceMetadata = {
      id: "x",
      title: "Cloud radar data",
      processingLevel: "2",
      authorsIncomplete: true,
      authors: "Doe, J.",
      type: "dataset",
    };
    expect(exportReference(level, "bibtex")).toContain(
      "note = {Processing level: 2}",
    );
    expect(exportReference(level, "ris")).toContain(
      "N1  - Processing level: 2",
    );
    expect(JSON.parse(exportReference(level, "csl"))[0].note).toBe(
      "Author list incomplete (et al.). Processing level: 2",
    );
  });
  it("exports a bachelor's thesis as a generic thesis that keeps its degree", () => {
    const thesis: ReferenceMetadata = {
      id: "roe-2022",
      authors: "Roe, A.",
      year: "2022",
      title: "Snow on radar",
      type: "thesis",
      genre: "Bachelor's thesis",
      publisher: "University of Bonn",
    };
    const bib = referenceToBibtex(thesis);
    expect(bib).toMatch(/^@thesis\{/u);
    expect(bib).toMatch(/type = \{Bachelor's thesis\}/u);
    expect(exportReference(thesis, "ris")).toMatch(/^TY {2}- THES$/mu);
    expect(exportReference(thesis, "ris")).toMatch(
      /^M3 {2}- Bachelor's thesis$/mu,
    );
    const csl = JSON.parse(exportReference(thesis, "csl"))[0];
    expect([csl.type, csl.genre]).toEqual(["thesis", "Bachelor's thesis"]);
  });
  it("exports every related resource, several of one role included", () => {
    const ris = exportReference(
      {
        id: "doe-2023",
        title: "Snowfall retrievals",
        doi: "10.1175/x",
        related:
          "data\tData\thttps://example.org/d1\ndata\tData\thttps://example.org/d2\ncode\tCode\thttps://example.org/c",
      },
      "ris",
    );
    for (const url of ["d1", "d2", "c"])
      expect(ris).toContain(`UR  - https://example.org/${url}`);
  });
  it("exports two fragments of one page as two resources", () => {
    const ris = exportReference(
      {
        id: "doe-2023",
        title: "Snowfall retrievals",
        related:
          "data\tData\thttps://example.org/files#raw\ndata\tProcessed\thttps://example.org/files#processed",
      },
      "ris",
    );
    expect(ris).toContain("UR  - https://example.org/files#raw");
    expect(ris).toContain("UR  - https://example.org/files#processed");
  });
  it("exports a list with a gap as the names given, marked incomplete", () => {
    const gapped: ReferenceMetadata = {
      id: "doe-2023",
      authors: "Doe, J.; Roe, A.; \u2026; Zoe, Z.",
      authorsIncomplete: true,
      year: "2023",
      title: "Snowfall retrievals",
      type: "article",
    };
    expect(referenceToBibtex(gapped)).toMatch(
      /author = \{Doe, J\. and Roe, A\. and Zoe, Z\. and others\}/u,
    );
    expect(
      JSON.parse(exportReference(gapped, "csl"))[0].author.map(
        (a: { family: string }) => a.family,
      ),
    ).toEqual(["Doe", "Roe", "Zoe"]);
    expect(exportReference(gapped, "ris")).not.toContain("\u2026");
  });
});
