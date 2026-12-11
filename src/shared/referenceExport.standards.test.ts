/**
 * The exports checked by the tools that consume them, not by their own
 * string shape: CSL-JSON against the official input schema
 * (tests/fixtures/csl/csl-data.schema.json, from
 * citation-style-language/schema) and rendered by citeproc-js, BibTeX
 * reparsed by a real BibTeX parser.
 */
import { readFileSync } from "node:fs";
import { initSync, parse as parseBibtex } from "@retorquere/bibtex-parser";
import Ajv from "ajv";
// @ts-expect-error citeproc-js ships no type declarations.
import CSL from "citeproc";
import { beforeAll, describe, expect, it } from "vitest";
import schema from "../../tests/fixtures/csl/csl-data.schema.json";
import { exportReference, referenceToBibtex } from "./referenceExport";
import type { ReferenceMetadata } from "./referenceMetadata";

beforeAll(() => {
  initSync({
    module: readFileSync(
      `${process.cwd()}/node_modules/@retorquere/bibtex-parser/dist/bibtex_parser_bg.wasm`,
    ),
  });
});

const records: Record<string, ReferenceMetadata> = {
  article: {
    id: "chen2021",
    type: "article",
    authors: "Chen, J.-Y.; Trömel, S.; von Terzi, L.",
    year: "2021",
    title: "Assessing the benefits of specific attenuation",
    containerTitle: "Journal of Hydrometeorology",
    volume: "22",
    issue: "10",
    pages: "2617-2631",
    doi: "10.1175/JHM-D-20-0299.1",
  },
  incomplete: {
    id: "frech2017",
    type: "article",
    authors: "Frech, M.",
    authorsIncomplete: true,
    year: "2017",
    yearSuffix: "a",
    title: "Monitoring the data quality",
    containerTitle: "Journal of Atmospheric and Oceanic Technology",
    volume: "34",
  },
  preprint: {
    id: "doe2023",
    type: "preprint",
    authors: "Doe, J.",
    year: "2023",
    title: "A preprint about clouds",
    arxiv: "2301.01234",
  },
  inPress: {
    id: "doe-inpress",
    type: "article",
    authors: "Doe, J.",
    status: "in press",
    title: "A forthcoming study",
    containerTitle: "Atmospheric Research",
  },
  report: {
    id: "wmo",
    type: "techreport",
    authors: "{World Meteorological Organization}",
    year: "2017",
    title: "International Cloud Atlas",
    containerTitle: "WMO",
    number: "407",
  },
};

const csl = (record: ReferenceMetadata) =>
  JSON.parse(exportReference(record, "csl"));

describe("CSL-JSON (official schema)", () => {
  const validate = new Ajv({ allErrors: true, strict: false }).compile(schema);
  for (const [name, record] of Object.entries(records)) {
    it(`${name} validates`, () => {
      const items = csl(record);
      expect(validate(items), JSON.stringify(validate.errors)).toBe(true);
    });
  }
});

/** A deliberately small author-date style: names, year, title. */
const STYLE = `<?xml version="1.0" encoding="utf-8"?>
<style xmlns="http://purl.org/net/xbiblio/csl" class="in-text" version="1.0">
  <info><title>Test</title><id>test</id><updated>2024-01-01T00:00:00+00:00</updated></info>
  <citation><layout><text variable="title"/></layout></citation>
  <bibliography et-al-min="99" et-al-use-first="99">
    <layout>
      <names variable="author"><name and="text" initialize-with=". " name-as-sort-order="first"/></names>
      <text value=", "/><date variable="issued"><date-part name="year"/></date>
      <text value=": "/><text variable="title"/>
    </layout>
  </bibliography>
</style>`;
const LOCALE = `<?xml version="1.0" encoding="utf-8"?>
<locale xmlns="http://purl.org/net/xbiblio/csl" version="1.0" xml:lang="en-US">
  <terms><term name="and">and</term><term name="et-al">et al.</term></terms>
</locale>`;

function render(items: Array<Record<string, unknown>>): string {
  const byId = new Map(items.map((item) => [item.id as string, item]));
  const engine = new CSL.Engine(
    {
      retrieveLocale: () => LOCALE,
      retrieveItem: (id: string) => byId.get(id),
    },
    STYLE,
  );
  engine.updateItems([...byId.keys()]);
  const [, entries] = engine.makeBibliography() as [unknown, string[]];
  return entries
    .join("")
    .replace(/<[^>]+>/g, "")
    .trim();
}

describe("CSL-JSON (rendered by citeproc-js)", () => {
  it("renders an article as written", () => {
    expect(render(csl(records.article as ReferenceMetadata))).toContain(
      "Chen, J.-Y., S. Trömel, and L. von Terzi, 2021: Assessing the benefits",
    );
  });

  it("an incomplete list gains no invented author", () => {
    const [item] = csl(records.incomplete as ReferenceMetadata);
    expect(item.author).toEqual([{ family: "Frech", given: "M." }]);
    expect(render([item])).toBe("Frech, M., 2017: Monitoring the data quality");
    // Why the names alone: the `literal: "others"` convention renders as
    // an author named "others".
    const literal = {
      ...item,
      id: "literal",
      author: [...item.author, { literal: "others" }],
    };
    expect(render([literal])).toContain("and others");
  });
});

describe("BibTeX (reparsed)", () => {
  const parse = (input: string) => parseBibtex(input, { english: [] });
  it("an incomplete list ends in `and others`", () => {
    const bibtex = referenceToBibtex(records.incomplete as ReferenceMetadata);
    expect(bibtex).toContain("author = {Frech, M. and others}");
    const result = parse(bibtex);
    expect(result.errors).toEqual([]);
    expect(result.entries[0]?.fields.author?.[0]).toMatchObject({
      lastName: "Frech",
    });
  });

  it("a preprint is @misc with its eprint, a status is pubstate, a report number is number", () => {
    const preprint = parse(
      referenceToBibtex(records.preprint as ReferenceMetadata),
    );
    expect(preprint.errors).toEqual([]);
    expect(preprint.entries[0]?.type).toBe("misc");
    expect(preprint.entries[0]?.fields.eprint).toBe("2301.01234");
    const inPress = parse(
      referenceToBibtex(records.inPress as ReferenceMetadata),
    );
    expect(inPress.entries[0]?.fields.pubstate).toBe("in press");
    expect(inPress.entries[0]?.fields.year).toBeUndefined();
    const report = parse(
      referenceToBibtex(records.report as ReferenceMetadata),
    );
    expect(report.entries[0]?.fields.number).toBe("407");
  });
});
