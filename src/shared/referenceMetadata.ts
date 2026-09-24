export type ReferenceMetadata = {
  id: string;
  authorShort?: string;
  year?: string;
  yearSuffix?: string;
  authors?: string;
  title?: string;
  containerTitle?: string;
  volume?: string;
  issue?: string;
  pages?: string;
  doi?: string;
  url?: string;
  type?: string;
  bibtexKey?: string;
  /** Plain-text form of the authoritative authored light-DOM body. */
  bodyText?: string;
};

const collapseWhitespace = (
  value: string | null | undefined,
): string | undefined => {
  const normalized = value?.replace(/\s+/g, " ").trim();
  return normalized || undefined;
};

export function normalizeDoi(
  value: string | null | undefined,
): string | undefined {
  const normalized = collapseWhitespace(value)
    ?.replace(/^doi:\s*/i, "")
    .replace(/^https?:\/\/(?:dx\.)?doi\.org\//i, "");
  return normalized || undefined;
}

export function readReferenceMetadata(element: HTMLElement): ReferenceMetadata {
  return {
    id: element.id,
    authorShort: collapseWhitespace(element.getAttribute("author-short")),
    year: collapseWhitespace(element.getAttribute("year")),
    yearSuffix: collapseWhitespace(element.getAttribute("year-suffix")),
    authors: collapseWhitespace(element.getAttribute("authors")),
    title: collapseWhitespace(element.getAttribute("publication-title")),
    containerTitle: collapseWhitespace(element.getAttribute("container-title")),
    volume: collapseWhitespace(element.getAttribute("volume")),
    issue: collapseWhitespace(element.getAttribute("issue")),
    pages: collapseWhitespace(element.getAttribute("pages")),
    doi: normalizeDoi(element.getAttribute("doi")),
    url: collapseWhitespace(element.getAttribute("url")),
    type: collapseWhitespace(element.getAttribute("type")),
    bibtexKey: collapseWhitespace(element.getAttribute("bibtex-key")),
    bodyText: collapseWhitespace(element.textContent),
  };
}

function yearLabel(metadata: ReferenceMetadata): string | undefined {
  const year = metadata.year;
  if (!year) return undefined;
  return `${year}${metadata.yearSuffix ?? ""}`;
}

export type CitationMode = "parenthetical" | "narrative" | "bare";

/**
 * Formats one normalized reference today while already accepting a list, so a
 * future public `refs` API can add multi-reference joins without replacing the
 * citation component's metadata/formatting boundary.
 */
export function formatCitation(
  references: readonly ReferenceMetadata[],
  mode: CitationMode,
): string {
  const parts = references.map((metadata) => {
    const author = metadata.authorShort || metadata.authors;
    const year = yearLabel(metadata);
    if (author && year) return `${author}, ${year}`;
    return author || year || metadata.id;
  });
  const joined = parts.join("; ");
  if (mode === "parenthetical") return `(${joined})`;
  if (mode === "narrative" && references.length === 1) {
    const metadata = references[0];
    const author = metadata?.authorShort || metadata?.authors;
    const year = metadata ? yearLabel(metadata) : undefined;
    if (author && year) return `${author} (${year})`;
  }
  return joined;
}

export function formatReferenceFallback(metadata: ReferenceMetadata): string {
  return [
    metadata.authors || metadata.authorShort,
    yearLabel(metadata),
    metadata.title,
    metadata.containerTitle,
    metadata.volume && metadata.issue
      ? `${metadata.volume}(${metadata.issue})`
      : metadata.volume,
    metadata.pages,
    metadata.doi ? `https://doi.org/${metadata.doi}` : metadata.url,
  ]
    .filter(Boolean)
    .join(", ");
}

/** One substitution per TeX-special character BibTeX field values can
 * plausibly contain - backslash and braces, plus the other characters TeX
 * gives special meaning: & % $ # _ (simple backslash escapes) and ~ ^
 * (which need a TeX command, not a bare backslash, to render literally). */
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

/** Single-pass escape: a global regex + function replacer scans the
 * ORIGINAL string exactly once, substituting each special character as
 * it's found - unlike a chain of `.replaceAll()` calls, none of the
 * escaped output (e.g. the `{}` a backslash's own `\textbackslash{}`
 * substitution introduces) is ever re-scanned/re-escaped by a later step
 * in the chain. */
function escapeBibtex(value: string): string {
  return value.replace(
    /[\\{}&%$#_~^]/g,
    (character) => BIBTEX_ESCAPES[character] ?? character,
  );
}

function defaultBibtexKey(metadata: ReferenceMetadata): string {
  const author = (metadata.authorShort || metadata.authors || "reference")
    .split(/[;,\s]+/)[0]
    ?.normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9]/gi, "")
    .toLowerCase();
  const year = metadata.year?.replace(/[^0-9a-z]/gi, "") || "nd";
  return `${author || "reference"}${year}${metadata.yearSuffix ?? ""}`;
}

/**
 * The BibTeX field a reference's `containerTitle` maps onto for a given
 * entry type - only for the types this best-effort export actually knows
 * how to place correctly. An unrecognized/missing type has no known
 * container field, so `containerTitle` is simply omitted rather than
 * guessed under the wrong key.
 */
function containerField(entryType: string): string | undefined {
  if (entryType === "article") return "journal";
  if (entryType === "inproceedings") return "booktitle";
  return undefined;
}

/**
 * Best-effort BibTeX export. Missing metadata is omitted, never invented -
 * including the entry type itself: an unrecognized or absent `type`
 * defaults to `@misc` (a safe, generic BibTeX type), never `@article`,
 * which would misrepresent e.g. a report or dataset as a journal article.
 */
export function referenceToBibtex(metadata: ReferenceMetadata): string {
  const entryType =
    metadata.type?.replace(/[^a-z]/gi, "").toLowerCase() || "misc";
  const key = metadata.bibtexKey || defaultBibtexKey(metadata);
  const container = containerField(entryType);
  const fields: Array<[string, string | undefined]> = [
    [
      "author",
      metadata.authors
        ?.split(";")
        .map((part) => part.trim())
        .filter(Boolean)
        .join(" and "),
    ],
    ["title", metadata.title],
    ...(container
      ? ([[container, metadata.containerTitle]] as Array<
          [string, string | undefined]
        >)
      : []),
    [
      "year",
      metadata.year
        ? `${metadata.year}${metadata.yearSuffix ?? ""}`
        : undefined,
    ],
    ["volume", metadata.volume],
    ["number", metadata.issue],
    ["pages", metadata.pages],
    ["doi", metadata.doi],
    ["url", metadata.url],
  ];
  const rendered = fields
    .filter((field): field is [string, string] => Boolean(field[1]))
    .map(([name, value]) => `  ${name} = {${escapeBibtex(value)}},`);
  return `@${entryType}{${key}${rendered.length ? `,\n${rendered.join("\n")}\n` : "\n"}}`;
}
