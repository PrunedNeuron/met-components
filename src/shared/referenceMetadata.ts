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
    title: collapseWhitespace(element.getAttribute("title")),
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

function escapeBibtex(value: string): string {
  return value
    .replaceAll("\\", "\\textbackslash{}")
    .replaceAll("{", "\\{")
    .replaceAll("}", "\\}");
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

/** Best-effort BibTeX export. Missing metadata is omitted, never invented. */
export function referenceToBibtex(metadata: ReferenceMetadata): string {
  const entryType =
    metadata.type?.replace(/[^a-z]/gi, "").toLowerCase() || "article";
  const key = metadata.bibtexKey || defaultBibtexKey(metadata);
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
    ["journal", metadata.containerTitle],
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
