import { isSafeUrl } from "./urlSafety";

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
  publisher?: string;
  editor?: string;
  isbn?: string;
  issn?: string;
  abstract?: string;
  language?: string;
  date?: string;
  arxiv?: string;
  pmid?: string;
  license?: string;
  keywords?: string;
  /** Plain-text form of the authoritative authored light-DOM body. */
  bodyText?: string;
};

const CONTENT_SOURCES = ["auto", "manual", "generated"] as const;
export type ContentSource = (typeof CONTENT_SOURCES)[number];
const AUTHOR_STYLES = [
  "meteo",
  "surname-first",
  "initials-first",
  "full-name",
] as const;
export type AuthorStyle = (typeof AUTHOR_STYLES)[number];
/** How the last author of a generated entry is joined: `and`, `&`, or a bare comma list. */
const AUTHOR_CONJUNCTIONS = ["and", "ampersand", "none"] as const;
export type AuthorConjunction = (typeof AUTHOR_CONJUNCTIONS)[number];

/** Generated entries are the default: metadata is the single source of truth. */
export const resolveContentSource = (value: unknown): ContentSource =>
  CONTENT_SOURCES.includes(value as ContentSource)
    ? (value as ContentSource)
    : "generated";

export const resolveAuthorConjunction = (value: unknown): AuthorConjunction =>
  AUTHOR_CONJUNCTIONS.includes(value as AuthorConjunction)
    ? (value as AuthorConjunction)
    : "and";

export const resolveAuthorStyle = (value: unknown): AuthorStyle =>
  AUTHOR_STYLES.includes(value as AuthorStyle)
    ? (value as AuthorStyle)
    : "meteo";

/** Server-generated fallback nodes are kept in the light DOM for no-JS readers. */
export const GENERATED_REFERENCE_ATTRIBUTE = "data-met-reference-generated";

/** Only authored content counts as a manual body or preview fallback. */
export function referenceAuthoredBodyText(
  element: Element,
): string | undefined {
  return collapseWhitespace(
    Array.from(element.childNodes)
      .filter(
        (node) =>
          node.nodeType !== Node.COMMENT_NODE &&
          !(
            node instanceof Element &&
            node.hasAttribute(GENERATED_REFERENCE_ATTRIBUTE)
          ),
      )
      .map((node) => node.textContent ?? "")
      .join(""),
  );
}

export type ResolvedReferenceContent = "manual" | "generated" | "empty";

export function resolveReferenceContent(
  source: ContentSource,
  hasManual: boolean,
  hasGenerated: boolean,
): ResolvedReferenceContent {
  if (source === "generated" && hasGenerated) return "generated";
  if (hasManual) return "manual";
  return hasGenerated ? "generated" : "empty";
}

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
    publisher: collapseWhitespace(element.getAttribute("publisher")),
    editor: collapseWhitespace(element.getAttribute("editor")),
    isbn: collapseWhitespace(element.getAttribute("isbn")),
    issn: collapseWhitespace(element.getAttribute("issn")),
    abstract: collapseWhitespace(element.getAttribute("abstract")),
    language: collapseWhitespace(element.getAttribute("language")),
    date: collapseWhitespace(element.getAttribute("date")),
    arxiv: collapseWhitespace(element.getAttribute("arxiv")),
    pmid: collapseWhitespace(element.getAttribute("pmid")),
    license: collapseWhitespace(element.getAttribute("license")),
    keywords: collapseWhitespace(element.getAttribute("keywords")),
    bodyText: referenceAuthoredBodyText(element),
  };
}

function yearLabel(metadata: ReferenceMetadata): string | undefined {
  const year = metadata.year;
  if (!year) return undefined;
  return `${year}${metadata.yearSuffix ?? ""}`;
}

/** The family name of one `"Surname, Initials"` author entry. */
function familyName(author: string): string {
  return author.split(",")[0]?.trim() ?? author.trim();
}

/** Splits the semicolon-separated `authors` attribute into its entries. */
function splitAuthors(authors: string | undefined): string[] {
  return (authors ?? "")
    .split(";")
    .map((part) => part.trim())
    .filter(Boolean);
}

function initial(token: string): string {
  const normalized = token.normalize("NFC");
  const first = Array.from(normalized)[0];
  return first ? `${first.toUpperCase()}.` : "";
}

/** Keep existing initials; abbreviate each given-name word and hyphenated part. */
function givenInitials(given: string): string {
  return given
    .split(/\s+/u)
    .filter(Boolean)
    .map((word) =>
      word
        .split("-")
        .map((part) => (/^(?:\p{L}\.)+$/u.test(part) ? part : initial(part)))
        .join("-"),
    )
    .join(" ");
}

/** Authors use `Family, Given[, suffix]`; an unparsed name stays literal. */
export function formatAuthors(
  authors: string | undefined,
  style: AuthorStyle,
  conjunction: AuthorConjunction = "and",
): string | undefined {
  const formatted = splitAuthors(authors).map((author, index) => {
    const [family, given, ...suffixParts] = author
      .split(",")
      .map((part) => part.trim());
    if (!family || !given) return author;
    const suffix = suffixParts.filter(Boolean).join(", ");
    const initials = givenInitials(given);
    const inverted = `${family}, ${initials}${suffix ? `, ${suffix}` : ""}`;
    const natural = `${style === "full-name" ? given : initials} ${family}${suffix ? `, ${suffix}` : ""}`;
    if (style === "surname-first" || (style === "meteo" && index === 0)) {
      return inverted;
    }
    return natural;
  });
  return formatted.length ? joinAuthors(formatted, conjunction) : undefined;
}

/**
 * `A`, `A and B`, `A, B, and C`: the serial comma stays, the word before
 * the last author is the chosen conjunction (`none` keeps a bare comma list).
 */
export function joinAuthors(
  names: readonly string[],
  conjunction: AuthorConjunction,
): string {
  const word = conjunction === "ampersand" ? "&" : "and";
  if (conjunction === "none" || names.length < 2) return names.join(", ");
  if (names.length === 2) return `${names[0]} ${word} ${names[1]}`;
  return `${names.slice(0, -1).join(", ")}, ${word} ${names[names.length - 1]}`;
}

/**
 * The conventional short author label for author-year citations
 * (Copernicus/AMS/APA): one author -> "Surname", two -> "Surname and
 * Surname", three or more -> "Surname et al.". Only used when a reference
 * has no authored `author-short`, which always wins.
 */
export function deriveAuthorShort(
  authors: string | undefined,
): string | undefined {
  const names = splitAuthors(authors).map(familyName).filter(Boolean);
  const [first, second] = names;
  if (!first) return undefined;
  if (names.length === 1) return first;
  if (names.length === 2) return `${first} and ${second}`;
  return `${first} et al.`;
}

/** The author label a citation shows for a reference. */
function citationAuthor(metadata: ReferenceMetadata): string | undefined {
  return metadata.authorShort || deriveAuthorShort(metadata.authors);
}

/**
 * Inline citation grammar:
 * - `parenthetical` - (Frech et al., 2017)
 * - `narrative`     - Frech et al. (2017)
 * - `bare`          - Frech et al., 2017 (no brackets, for use inside
 *                     authored parentheses)
 * - `author`        - Frech et al.
 * - `year`          - (2017) - author suppressed, for when the sentence
 *                     already names the author
 */
export type CitationMode =
  | "parenthetical"
  | "narrative"
  | "bare"
  | "author"
  | "year";

/** The document-level citation style a bibliography chooses (as in CSL). */
type CitationStyle = "author-year" | "numeric" | "superscript";

/** One piece of a rendered citation: plain punctuation, or a linked item. */
export type CitationPart = (
  | { kind: "text"; value: string }
  | { kind: "link"; value: string; target: string }
) & {
  /** Part of a superscript number group (`citation-style="superscript"`):
   * rendered raised, while a narrative citation's author stays on the line. */
  superscript?: true;
};

export type CitationOptions = {
  mode?: CitationMode;
  style?: CitationStyle;
  /** CSL-style collapsing: group same-author years / compress number ranges. */
  collapse?: boolean;
  /** Text before the first item, e.g. "see" or "e.g.,". */
  prefix?: string;
  /** Locator or note after the last item, e.g. "p. 12" or "Fig. 3". */
  suffix?: string;
  /** A reference's ordinal in its bibliography (numeric styles). */
  numberOf?: (id: string) => number | undefined;
};

const text = (value: string): CitationPart => ({ kind: "text", value });
const link = (value: string, target: string): CitationPart => ({
  kind: "link",
  value,
  target,
});

/** Joins a suffix the way Pandoc/CSL locators read: ", p. 12" - unless the
 * author already started it with punctuation. */
function suffixText(suffix: string | undefined): string {
  if (!suffix) return "";
  return /^[,;.:]/.test(suffix) ? suffix : `, ${suffix}`;
}

function prefixText(prefix: string | undefined): string {
  return prefix ? `${prefix} ` : "";
}

/** Joins a list in running prose: "A", "A and B", "A, B and C". */
function proseJoin(parts: CitationPart[][]): CitationPart[] {
  const out: CitationPart[] = [];
  parts.forEach((part, index) => {
    if (index > 0) {
      out.push(text(index === parts.length - 1 ? " and " : ", "));
    }
    out.push(...part);
  });
  return out;
}

function interleave(
  parts: CitationPart[][],
  separator: string,
): CitationPart[] {
  return parts.flatMap((part, index) =>
    index === 0 ? part : [text(separator), ...part],
  );
}

type AuthorGroup = {
  author: string | undefined;
  /** Who the authors are, not how they are abbreviated: "Smith et al." can
   * stand for different teams, which must never be merged into one group. */
  identity: string | undefined;
  items: ReferenceMetadata[];
};

function authorIdentity(metadata: ReferenceMetadata): string | undefined {
  const authors = splitAuthors(metadata.authors);
  if (authors.length > 0) {
    return authors
      .map((name) => name.replace(/\s+/g, " ").toLowerCase())
      .join(";");
  }
  return citationAuthor(metadata);
}

/**
 * CSL "year" collapsing: items by the same author are pulled together at
 * the position of that author's first item, keeping cited order otherwise.
 */
function groupByAuthor(
  references: readonly ReferenceMetadata[],
  collapse: boolean,
): AuthorGroup[] {
  const groups: AuthorGroup[] = [];
  for (const metadata of references) {
    const author = citationAuthor(metadata);
    const identity = authorIdentity(metadata);
    const existing =
      collapse && author && identity
        ? groups.find(
            (group) => group.author === author && group.identity === identity,
          )
        : undefined;
    if (existing) existing.items.push(metadata);
    else groups.push({ author, identity, items: [metadata] });
  }
  return groups;
}

function authorYearParts(
  references: readonly ReferenceMetadata[],
  options: CitationOptions,
): CitationPart[] {
  const mode = options.mode ?? "parenthetical";
  const groups = groupByAuthor(references, options.collapse !== false);
  const yearLinks = (group: AuthorGroup) =>
    interleave(
      group.items.map((item) => [link(yearLabel(item) ?? item.id, item.id)]),
      ", ",
    );

  if (mode === "author") {
    return proseJoin(
      groups.map((group) => [
        link(
          group.author ?? group.items[0]?.id ?? "",
          group.items[0]?.id ?? "",
        ),
      ]),
    );
  }
  if (mode === "year") {
    return [
      text(`(${prefixText(options.prefix)}`),
      ...interleave(groups.map(yearLinks), "; "),
      text(`${suffixText(options.suffix)})`),
    ];
  }
  if (mode === "narrative") {
    const body = proseJoin(
      groups.map((group, index) => {
        const first = group.items[0];
        const isLast = index === groups.length - 1;
        if (!group.author || !first) {
          // No author metadata: the year (with its suffix) still reads
          // better than an internal id, as in the other modes.
          return group.items.map((item) =>
            link(yearLabel(item) ?? item.id, item.id),
          );
        }
        if (!group.items.some((item) => yearLabel(item))) {
          return [link(group.author, first.id)];
        }
        return [
          text(`${group.author} (`),
          ...yearLinks(group),
          text(`${isLast ? suffixText(options.suffix) : ""})`),
        ];
      }),
    );
    return options.prefix ? [text(prefixText(options.prefix)), ...body] : body;
  }
  // parenthetical / bare
  const body = interleave(
    groups.map((group) => {
      const [first, ...rest] = group.items;
      if (!first) return [];
      const firstYear = yearLabel(first);
      const head =
        group.author && firstYear
          ? `${group.author}, ${firstYear}`
          : group.author || firstYear || first.id;
      return [
        link(head, first.id),
        ...rest.flatMap((item) => [
          text(", "),
          link(yearLabel(item) ?? item.id, item.id),
        ]),
      ];
    }),
    "; ",
  );
  const open = mode === "parenthetical" ? "(" : "";
  const close = mode === "parenthetical" ? ")" : "";
  return [
    text(`${open}${prefixText(options.prefix)}`),
    ...body,
    text(`${suffixText(options.suffix)}${close}`),
  ];
}

/**
 * Numeric citation numbers, compressed into ranges when collapsing
 * ("1-3, 5" - CSL "citation-number" collapsing; two neighbours stay a
 * list, as in IEEE/Vancouver). Unknown numbers render as "?" - the LaTeX
 * convention for an unresolved citation.
 */
function numericItems(
  references: readonly ReferenceMetadata[],
  options: CitationOptions,
): CitationPart[] {
  const numbered = references.map((metadata) => ({
    id: metadata.id,
    n: options.numberOf?.(metadata.id),
  }));
  const known = numbered
    .filter((item): item is { id: string; n: number } => item.n !== undefined)
    .sort((a, b) => a.n - b.n);
  const unknown = numbered.filter((item) => item.n === undefined);
  const parts: CitationPart[][] = [];
  if (options.collapse === false) {
    for (const item of numbered) {
      parts.push([link(item.n === undefined ? "?" : String(item.n), item.id)]);
    }
  } else {
    let index = 0;
    while (index < known.length) {
      let end = index;
      while (
        end + 1 < known.length &&
        (known[end + 1]?.n ?? 0) === (known[end]?.n ?? 0) + 1
      ) {
        end += 1;
      }
      const start = known[index];
      const stop = known[end];
      if (start && stop && end - index >= 2) {
        parts.push([
          link(String(start.n), start.id),
          text("\u2013"),
          link(String(stop.n), stop.id),
        ]);
      } else {
        for (let k = index; k <= end; k += 1) {
          const item = known[k];
          if (item) parts.push([link(String(item.n), item.id)]);
        }
      }
      index = end + 1;
    }
    for (const item of unknown) parts.push([link("?", item.id)]);
  }
  return interleave(parts, ", ");
}

function numericParts(
  references: readonly ReferenceMetadata[],
  options: CitationOptions,
): CitationPart[] {
  const mode = options.mode ?? "parenthetical";
  const superscript = options.style === "superscript";
  const [open, close] = superscript ? ["", ""] : ["[", "]"];
  const numbers: CitationPart[] = [
    text(`${open}${prefixText(options.prefix)}`),
    ...numericItems(references, options),
    text(`${suffixText(options.suffix)}${close}`),
  ].map((part) => (superscript ? { ...part, superscript: true } : part));
  if (mode === "author") {
    return proseJoin(
      groupByAuthor(references, true).map((group) => [
        link(
          group.author ?? group.items[0]?.id ?? "",
          group.items[0]?.id ?? "",
        ),
      ]),
    );
  }
  if (mode === "narrative") {
    const authors = groupByAuthor(references, true).map((group) => [
      text(group.author ?? group.items[0]?.id ?? ""),
    ]);
    return [...proseJoin(authors), text(superscript ? "" : " "), ...numbers];
  }
  return numbers;
}

/** Merges adjacent text parts and drops empty ones. */
function normalizeParts(parts: CitationPart[]): CitationPart[] {
  const out: CitationPart[] = [];
  for (const part of parts) {
    if (part.kind === "text") {
      if (!part.value) continue;
      const last = out[out.length - 1];
      // Never merge across a superscript boundary: "Frech et al." stays
      // on the line, the number group is raised.
      if (last?.kind === "text" && last.superscript === part.superscript) {
        last.value += part.value;
        continue;
      }
      out.push({ ...part });
    } else {
      out.push(part);
    }
  }
  return out;
}

/**
 * The structured form of an inline citation: punctuation as text and each
 * cited item as its own link, so a multi-reference citation links every
 * year/number to its own entry. A single reference with no surrounding
 * text collapses to exactly one link carrying the whole label (so a
 * single citation's link text stays "(Frech et al., 2017)", as before).
 */
export function buildCitationParts(
  references: readonly ReferenceMetadata[],
  options: CitationOptions = {},
): CitationPart[] {
  if (references.length === 0) return [];
  const raw =
    options.style === "numeric" || options.style === "superscript"
      ? numericParts(references, options)
      : authorYearParts(references, options);
  const parts = normalizeParts(raw);
  const first = references[0];
  const mixed =
    parts.some((part) => part.superscript) &&
    parts.some((part) => !part.superscript);
  if (references.length === 1 && first && !mixed) {
    return [link(citationPartsText(parts), first.id)];
  }
  return parts;
}

export function citationPartsText(parts: readonly CitationPart[]): string {
  return parts.map((part) => part.value).join("");
}

/**
 * Formats one or more normalized references as a plain-text citation
 * label (the accessible/searchable form of buildCitationParts()).
 */
export function formatCitation(
  references: readonly ReferenceMetadata[],
  mode: CitationMode,
  options: Omit<CitationOptions, "mode"> = {},
): string {
  return citationPartsText(
    buildCitationParts(references, { ...options, mode }),
  );
}

/** The pieces of a metadata-generated bibliography entry, in the
 * "Authors, Year: Title, Container, Volume(Issue), Pages, DOI" order the
 * hand-written entries on the wiki already follow. */
export type ReferenceFallbackParts = {
  lead?: string;
  title?: string;
  container?: string;
  details?: string;
  doiUrl?: string;
  url?: string;
};

export function referenceFallbackParts(
  metadata: ReferenceMetadata,
  authorStyle: AuthorStyle = "meteo",
  authorConjunction: AuthorConjunction = "and",
): ReferenceFallbackParts {
  const authors =
    formatAuthors(metadata.authors, authorStyle, authorConjunction) ??
    metadata.authorShort;
  const year = yearLabel(metadata);
  const lead = [authors, year].filter(Boolean).join(", ") || undefined;
  const volume =
    metadata.volume && metadata.issue
      ? `${metadata.volume}(${metadata.issue})`
      : metadata.volume;
  const details = [volume, metadata.pages?.replace(/\.+$/u, "")]
    .filter(Boolean)
    .join(", ");
  return {
    lead,
    title: metadata.title?.replace(/\.+$/u, ""),
    container: metadata.containerTitle,
    details: details || undefined,
    doiUrl: metadata.doi ? doiUrl(metadata.doi) : undefined,
    url:
      !metadata.doi && metadata.url && isSafeUrl(metadata.url, false)
        ? metadata.url
        : undefined,
  };
}

export function hasGeneratedReference(metadata: ReferenceMetadata): boolean {
  const {
    lead,
    title,
    container,
    details,
    doiUrl: doi,
    url,
  } = referenceFallbackParts(metadata);
  return Boolean(lead || title || container || details || doi || url);
}

/** A resolvable https://doi.org URL. Each path segment is percent-encoded,
 * so DOIs containing `#`, `?` or spaces stay one working link. */
export function doiUrl(doi: string): string {
  // RFC 3986 encoding, exactly PHP's rawurlencode() (the server writes the
  // same URL - component.php referenceFallbackHtml()).
  const encode = (segment: string) =>
    encodeURIComponent(segment).replace(
      /[!'()*]/g,
      (c) => `%${c.charCodeAt(0).toString(16).toUpperCase()}`,
    );
  return `https://doi.org/${doi.split("/").map(encode).join("/")}`;
}

export function formatReferenceFallback(
  metadata: ReferenceMetadata,
  authorStyle: AuthorStyle = "meteo",
  authorConjunction: AuthorConjunction = "and",
): string {
  const parts = referenceFallbackParts(
    metadata,
    authorStyle,
    authorConjunction,
  );
  const head = [parts.lead, parts.title].filter(Boolean).join(": ");
  const value = [
    head,
    parts.container,
    parts.details,
    parts.doiUrl ?? parts.url,
  ]
    .filter(Boolean)
    .join(", ");
  return value && !/[.!?]$/u.test(value) ? `${value}.` : value;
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
    ["publisher", metadata.publisher],
    [
      "editor",
      metadata.editor
        ?.split(";")
        .map((part) => part.trim())
        .filter(Boolean)
        .join(" and "),
    ],
    ["isbn", metadata.isbn],
    ["issn", metadata.issn],
    ["abstract", metadata.abstract],
    ["language", metadata.language],
    ["eprint", metadata.arxiv],
    ["pmid", metadata.pmid],
    ["keywords", metadata.keywords],
    ["doi", metadata.doi],
    ["url", metadata.url],
  ];
  const rendered = fields
    .filter((field): field is [string, string] => Boolean(field[1]))
    .map(([name, value]) => `  ${name} = {${escapeBibtex(value)}},`);
  return `@${entryType}{${key}${rendered.length ? `,\n${rendered.join("\n")}\n` : "\n"}}`;
}
