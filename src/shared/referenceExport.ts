/**
 * Interchange formats for one reference: BibTeX, RIS and CSL-JSON. Loaded
 * on demand (the export actions import it when used), so pages pay
 * nothing for it until a reader copies a record.
 */

import { eventDateIso, parseEventDate } from "./eventDate";
import {
  parseAuthorName,
  type ReferenceMetadata,
  relatedLinks,
} from "./referenceMetadata";
import { relatedKey } from "./referenceRelated";

/** The named entries of a list; a "…" gap names no one (the list is
 * marked incomplete instead). */
const splitNames = (value: string | undefined) =>
  (value ?? "")
    .split(";")
    .map((part) => part.trim())
    .filter((part) => part && part !== "\u2026");

const asciiFold = (value: string) =>
  value.normalize("NFKD").replace(/[̀-ͯ]/g, "").replace(/ß/g, "ss");

/** BibTeX/CSL/RIS entry kinds for the `type` attribute (BibTeX names;
 * `bibtex` where the BibTeX entry type differs from the key). */
export const EXPORT_TYPES: Readonly<
  Record<string, { csl: string; ris: string; bibtex?: string }>
> = {
  article: { csl: "article-journal", ris: "JOUR" },
  inproceedings: { csl: "paper-conference", ris: "CPAPER" },
  conference: { csl: "paper-conference", ris: "CPAPER" },
  book: { csl: "book", ris: "BOOK" },
  incollection: { csl: "chapter", ris: "CHAP" },
  inbook: { csl: "chapter", ris: "CHAP" },
  techreport: { csl: "report", ris: "RPRT" },
  report: { csl: "report", ris: "RPRT" },
  phdthesis: { csl: "thesis", ris: "THES" },
  mastersthesis: { csl: "thesis", ris: "THES" },
  thesis: { csl: "thesis", ris: "THES" },
  dataset: { csl: "dataset", ris: "DATA" },
  software: { csl: "software", ris: "COMP" },
  unpublished: { csl: "manuscript", ris: "UNPB" },
  // A preprint (arXiv, EarthArXiv, ...): CSL's "article" is the
  // unreviewed-article type; BibTeX has no preprint entry, so it is the
  // conventional @misc with its eprint fields.
  preprint: { csl: "article", ris: "UNPB", bibtex: "misc" },
  manual: { csl: "book", ris: "BOOK" },
  booklet: { csl: "pamphlet", ris: "PAMP" },
  proceedings: { csl: "book", ris: "CONF" },
  online: { csl: "webpage", ris: "ELEC" },
  patent: { csl: "patent", ris: "PAT" },
  misc: { csl: "document", ris: "GEN" },
};

/** CSL and other common names for the `type` attribute, as the BibTeX name
 * their export uses (the preview's labels accept the same names). */
const TYPE_ALIASES: Record<string, string> = {
  "article-journal": "article",
  "article-magazine": "article",
  "article-newspaper": "article",
  journal: "article",
  "paper-conference": "inproceedings",
  chapter: "incollection",
  "report-technical": "techreport",
  webpage: "online",
  "post-weblog": "online",
  website: "online",
  manuscript: "unpublished",
  pamphlet: "booklet",
  data: "dataset",
};

function entryType(metadata: ReferenceMetadata): string {
  const authored = metadata.type?.trim().toLowerCase();
  if (!authored) return "misc";
  const alias = TYPE_ALIASES[authored.replace(/[\s_]+/g, "-")];
  if (alias) return alias;
  const type = authored.replace(/[^a-z]/g, "");
  return TYPE_ALIASES[type] ?? (type || "misc");
}

/* ---------- BibTeX ---------- */

/** TeX-special characters in ordinary text fields. */
const BIBTEX_ESCAPES: Readonly<Record<string, string>> = {
  "\\": "\\textbackslash{}",
  "{": "\\{",
  "}": "\\}",
  "&": "\\&",
  "%": "\\%",
  $: "\\$",
  "#": "\\#",
  _: "\\_",
  "~": "\\textasciitilde{}",
  "^": "\\textasciicircum{}",
};

/** Single pass, so no substitution is ever escaped twice. */
function escapeText(value: string): string {
  return value.replace(/[\\{}&%$#_~^]/g, (c) => BIBTEX_ESCAPES[c] ?? c);
}

/** Verbatim fields (doi, url, eprint) are read literally by biblatex and
 * the url package: only braces, which would unbalance the field, are
 * percent-encoded. `_`, `%` and `#` stay exactly as in the identifier. */
function encodeVerbatim(value: string): string {
  return value.replace(/[{}]/g, (c) => (c === "{" ? "%7B" : "%7D"));
}

/** A name list: `Family, Given and ...`; an institution stays one
 * braced unit so it is never split into family/given. An incomplete list
 * ends in BibTeX's own `and others`, never posing as complete. */
function encodeNames(
  value: string | undefined,
  incomplete = false,
): string | undefined {
  const names = splitNames(value).map((name) => {
    const parsed = parseAuthorName(name);
    if (parsed.literal) return `{${escapeText(parsed.literal)}}`;
    return escapeText(name);
  });
  if (names.length && incomplete) names.push("others");
  return names.length ? names.join(" and ") : undefined;
}

/** "2617-2631" / "3277–3297" -> "2617--2631" (BibTeX's range dash). */
const encodePages = (pages: string) =>
  escapeText(pages.replace(/\s*[-‐-―]+\s*/gu, "--"));

/** The field a container title maps onto for each entry type. */
function containerField(type: string): string | undefined {
  switch (type) {
    case "article":
      return "journal";
    case "inproceedings":
    case "conference":
    case "incollection":
    case "inbook":
      return "booktitle";
    case "techreport":
    case "report":
      return "institution";
    case "phdthesis":
    case "mastersthesis":
    case "thesis":
      return "school";
    case "book":
      return "series";
    default:
      return "howpublished";
  }
}

/** Keep values without a dedicated field once, in the format's notes.
 * CSL accepts literal event dates, BibLaTeX requires ISO, RIS has no tag. */
function recordNotes(
  metadata: ReferenceMetadata,
  format: ExportFormat,
  eventIso?: string,
): string[] {
  const notes: string[] = [];
  if (
    metadata.presentation &&
    (format === "bibtex" || metadata.genre) &&
    metadata.genre !== metadata.presentation
  )
    notes.push(metadata.presentation);
  if (metadata.eventDate && format !== "csl" && !eventIso)
    notes.push(`Event date: ${metadata.eventDate}`);
  if (metadata.processingLevel)
    notes.push(`Processing level: ${metadata.processingLevel}`);
  return notes;
}

/** Surname-based key: "chen2021", "vonterzi2022a", "worldmeteorological2017". */
function bibtexKey(metadata: ReferenceMetadata): string {
  if (metadata.bibtexKey) {
    const authored = metadata.bibtexKey.replace(/[^A-Za-z0-9_:.+-]/g, "");
    if (authored) return authored;
  }
  const first = splitNames(metadata.authors)[0];
  const parsed = first ? parseAuthorName(first) : undefined;
  const name =
    parsed?.literal?.split(/\s+/).slice(0, 2).join("") ??
    (parsed
      ? `${parsed.particle ?? ""}${parsed.family}`
      : metadata.authorShort
          ?.replace(/\s+et al\.?$/u, "")
          .split(/\s+(?:and|&)\s+/u)[0]);
  const author =
    asciiFold(name ?? "")
      .replace(/[^a-z0-9]/gi, "")
      .toLowerCase() || "reference";
  const year = metadata.year?.replace(/[^0-9]/g, "") || "nd";
  return `${author}${year}${metadata.yearSuffix?.replace(/[^a-z]/gi, "") ?? ""}`;
}

/**
 * A BibTeX record. Missing metadata is omitted, never invented: an
 * unknown or absent `type` is `@misc`. Each field is encoded for what it
 * is - text escaped, the title's capitalisation protected, identifiers
 * verbatim, page ranges with `--`, the year without its a/b suffix
 * (which belongs to the key and to the citation label only).
 */
export function referenceToBibtex(metadata: ReferenceMetadata): string {
  const type = entryType(metadata);
  const container = containerField(type);
  const thesis = container === "school";
  const { publisher, containerTitle } = publicationFields(metadata, type);
  const date = metadata.eventDate && parseEventDate(metadata.eventDate);
  const eventIso = date ? eventDateIso(date) : undefined;
  const fields: Array<[string, string | undefined]> = [
    ["author", encodeNames(metadata.authors, metadata.authorsIncomplete)],
    ["editor", encodeNames(metadata.editor)],
    // Double braces keep "C-band", "PAMTRA" and "Doppler" as written.
    ["title", metadata.title ? `{${escapeText(metadata.title)}}` : undefined],
    ["school", thesis && publisher ? escapeText(publisher) : undefined],
    [
      thesis ? "howpublished" : (container ?? "howpublished"),
      containerTitle && escapeText(containerTitle),
    ],
    ["year", metadata.year?.replace(/[a-z]$/i, "")],
    ["volume", metadata.volume && escapeText(metadata.volume)],
    // An article's issue, or a report's number.
    [
      "number",
      (metadata.issue ?? metadata.number) &&
        escapeText((metadata.issue ?? metadata.number) as string),
    ],
    ["pages", metadata.pages && encodePages(metadata.pages)],
    ["publisher", !thesis && publisher ? escapeText(publisher) : undefined],
    // A thesis or report states its kind ("Dissertation").
    ["type", metadata.genre && escapeText(metadata.genre)],
    ["version", metadata.version && escapeText(metadata.version)],
    // Where a conference contribution was given (biblatex `venue`).
    ["venue", metadata.eventPlace && escapeText(metadata.eventPlace)],
    // When it was given (biblatex `eventdate`, ISO 8601).
    ["eventdate", eventIso],
    [
      "note",
      recordNotes(metadata, "bibtex", eventIso).map(escapeText).join(". ") ||
        undefined,
    ],
    ["isbn", metadata.isbn && escapeText(metadata.isbn)],
    ["issn", metadata.issn && escapeText(metadata.issn)],
    ["abstract", metadata.abstract && escapeText(metadata.abstract)],
    ["language", metadata.language && escapeText(metadata.language)],
    ["keywords", metadata.keywords && escapeText(metadata.keywords)],
    ["eprint", metadata.arxiv && encodeVerbatim(metadata.arxiv)],
    ["archiveprefix", metadata.arxiv ? "arXiv" : undefined],
    ["pmid", metadata.pmid && encodeVerbatim(metadata.pmid)],
    ["doi", metadata.doi && encodeVerbatim(metadata.doi)],
    ["url", metadata.url && encodeVerbatim(metadata.url)],
    // "in press", "submitted": a publication status, never a year.
    [
      "pubstate",
      !metadata.year && metadata.status
        ? escapeText(metadata.status)
        : undefined,
    ],
  ];
  const rendered = fields
    .filter((field): field is [string, string] => Boolean(field[1]))
    .map(([name, value]) => `  ${name} = {${value}},`);
  return `@${EXPORT_TYPES[type]?.bibtex ?? type}{${bibtexKey(metadata)}${rendered.length ? `,\n${rendered.join("\n")}\n` : "\n"}}`;
}

// The extractor stores the university in publisher. A container can
// stand in for it. Keep a distinct series, never repeat the university.
function publicationFields(metadata: ReferenceMetadata, type: string) {
  if (containerField(type) !== "school") return metadata;
  const publisher = metadata.publisher ?? metadata.containerTitle;
  return {
    publisher,
    containerTitle:
      metadata.containerTitle === publisher
        ? undefined
        : metadata.containerTitle,
  };
}

/* ---------- RIS ---------- */

function referenceToRis(metadata: ReferenceMetadata): string {
  const type = entryType(metadata);
  const publication = publicationFields(metadata, type);
  const lines: string[] = [`TY  - ${EXPORT_TYPES[type]?.ris ?? "GEN"}`];
  const add = (tag: string, value: string | undefined) => {
    if (value) lines.push(`${tag}  - ${value.replace(/\s+/g, " ")}`);
  };
  for (const name of splitNames(metadata.authors)) {
    add("AU", parseAuthorName(name).literal ?? name);
  }
  for (const name of splitNames(metadata.editor)) {
    add("ED", parseAuthorName(name).literal ?? name);
  }
  add("TI", metadata.title);
  add(type === "article" ? "JO" : "T2", publication.containerTitle);
  add("PY", metadata.year?.replace(/[a-z]$/i, ""));
  add("DA", metadata.date);
  add("VL", metadata.volume);
  add("IS", metadata.issue);
  const [start, end] = (metadata.pages ?? "").split(/\s*[-‐-―]+\s*/u);
  add("SP", start);
  add("EP", end);
  add("PB", publication.publisher);
  add("M3", metadata.genre ?? metadata.presentation);
  add("ET", metadata.version);
  add("CY", metadata.eventPlace);
  for (const note of recordNotes(metadata, "ris")) add("N1", note);
  add("SN", metadata.isbn ?? metadata.issn);
  add("AB", metadata.abstract);
  add("LA", metadata.language);
  for (const keyword of (metadata.keywords ?? "").split(/[;,]/)) {
    add("KW", keyword.trim());
  }
  add("DO", metadata.doi);
  add("UR", metadata.url);
  // Related addresses are further links of the record.
  if (metadata.related) {
    const seen = new Set(metadata.url ? [relatedKey(metadata.url)] : []);
    for (const link of relatedLinks(metadata)) {
      const key = relatedKey(link.url);
      if (!seen.has(key)) add("UR", link.url);
      seen.add(key);
    }
  }
  lines.push("ER  - ");
  return `${lines.join("\r\n")}\r\n`;
}

/* ---------- CSL-JSON ---------- */

type CslName = {
  family?: string;
  given?: string;
  "non-dropping-particle"?: string;
  suffix?: string;
  literal?: string;
};

function cslNames(value: string | undefined): CslName[] | undefined {
  const names = splitNames(value).map((entry): CslName => {
    const parsed = parseAuthorName(entry);
    if (parsed.literal) return { literal: parsed.literal };
    const name: CslName = { family: parsed.family };
    if (parsed.given) name.given = parsed.given;
    if (parsed.particle) name["non-dropping-particle"] = parsed.particle;
    if (parsed.suffix) name.suffix = parsed.suffix;
    return name;
  });
  return names.length ? names : undefined;
}

/** One CSL-JSON item (https://citeproc-js.readthedocs.io/en/latest/csl-json/markup.html). */
function referenceToCsl(metadata: ReferenceMetadata): Record<string, unknown> {
  const type = entryType(metadata);
  const publication = publicationFields(metadata, type);
  // CSL has no "and others" name: an incomplete list carries the names
  // given only, and says so in a note (a literal "others" would print as
  // an author).
  const item: Record<string, unknown> = {
    id: metadata.id,
    type: EXPORT_TYPES[type]?.csl ?? "document",
    "citation-key": bibtexKey(metadata),
    author: cslNames(metadata.authors),
    editor: cslNames(metadata.editor),
    title: metadata.title,
    "container-title": publication.containerTitle,
    volume: metadata.volume,
    issue: metadata.issue,
    page: metadata.pages,
    publisher: publication.publisher,
    genre: metadata.genre ?? metadata.presentation,
    version: metadata.version,
    "event-place": metadata.eventPlace,
    DOI: metadata.doi,
    URL: metadata.url,
    ISBN: metadata.isbn,
    ISSN: metadata.issn,
    PMID: metadata.pmid,
    abstract: metadata.abstract,
    language: metadata.language,
    keyword: metadata.keywords,
    "year-suffix": metadata.yearSuffix,
    number: metadata.number,
    status: !metadata.year ? metadata.status : undefined,
    note:
      [
        ...(metadata.authorsIncomplete
          ? ["Author list incomplete (et al.)"]
          : []),
        ...recordNotes(metadata, "csl"),
      ].join(". ") || undefined,
  };
  if (metadata.eventDate) {
    const date = parseEventDate(metadata.eventDate);
    item["event-date"] = date
      ? { "date-parts": date.end ? [date.start, date.end] : [date.start] }
      : { literal: metadata.eventDate };
  }
  const dateParts = /^(\d{4})(?:-(\d{2}))?(?:-(\d{2}))?/.exec(
    metadata.date ?? metadata.year ?? "",
  );
  if (dateParts) {
    item.issued = {
      "date-parts": [dateParts.slice(1).filter(Boolean).map(Number)],
    };
  }
  for (const key of Object.keys(item)) {
    if (item[key] === undefined) delete item[key];
  }
  return item;
}

const EXPORT_FORMATS = ["bibtex", "ris", "csl"] as const;
export type ExportFormat = (typeof EXPORT_FORMATS)[number];

export function exportReference(
  metadata: ReferenceMetadata,
  format: ExportFormat,
): string {
  if (format === "ris") return referenceToRis(metadata);
  if (format === "csl") {
    return JSON.stringify([referenceToCsl(metadata)], null, 2);
  }
  return referenceToBibtex(metadata);
}
