import { type ExtractMode, resolveExtractMode } from "./extractMode";
import type { ExtractedFields, extractReference } from "./referenceExtract";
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
  /** Fields inferred from the body (`extract`), never authored attributes. */
  provenance?: Partial<Record<keyof ExtractedFields, "extracted">>;
  /** Extraction diagnostics: `conflict:<attribute>`, `authors-ambiguous`, ... */
  extractIssues?: string[];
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
    authoredBodyNodes(element)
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

/**
 * Authored body nodes a reference has set aside while it shows its
 * generated entry: detached, so a selection across the page can never copy
 * them, yet kept intact (attributes, formatting, state) to be put back the
 * moment the manual body is shown again.
 */
const parkedBodies = new WeakMap<Element, Node[]>();

/** The authored body, wherever it currently is. */
function authoredBodyNodes(element: Element): Node[] {
  return (
    parkedBodies.get(element) ??
    Array.from(element.childNodes).filter(
      (node) =>
        !(
          node instanceof Element &&
          node.hasAttribute(GENERATED_REFERENCE_ATTRIBUTE)
        ),
    )
  );
}

/**
 * Keeps exactly one content branch of a reference in the document: the
 * generated entry or the authored body. The other is removed (generated)
 * or parked (authored), so what a reader selects and copies is exactly
 * what is rendered - in every browser, including those that serialize
 * unslotted light-DOM nodes into the clipboard.
 */
export function showReferenceBranch(
  element: Element,
  branch: "manual" | "generated" | "empty",
): void {
  const generated = Array.from(element.children).filter((child) =>
    child.hasAttribute(GENERATED_REFERENCE_ATTRIBUTE),
  );
  if (branch === "generated") {
    const authored = Array.from(element.childNodes).filter(
      (node) =>
        node.nodeType !== Node.COMMENT_NODE &&
        !(
          node instanceof Element &&
          node.hasAttribute(GENERATED_REFERENCE_ATTRIBUTE)
        ),
    );
    if (authored.length === 0) return;
    for (const node of authored) node.remove();
    // While the generated entry shows, the authored body is parked, so
    // authored nodes in the document are a replacement body written from
    // outside (live edit, script): it supersedes the parked one.
    parkedBodies.set(element, authored);
    return;
  }
  for (const node of generated) node.remove();
  const parked = parkedBodies.get(element);
  if (parked) {
    parkedBodies.delete(element);
    element.prepend(...parked);
  }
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

/** The authored metadata attributes, read as they are. */
function readExplicitMetadata(element: HTMLElement): ReferenceMetadata {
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

/** Server-extracted fields (`data-met-extracted`), as the server saw the body. */
const SERVER_EXTRACTED_ATTRIBUTE = "data-met-extracted";
/** The body text each reference had when its server extraction was first used. */
const serverBodies = new WeakMap<Element, string | undefined>();

/** A reference's extraction mode: its own `extract`, else its bibliography's. */
function referenceExtractMode(element: Element): ExtractMode {
  return (
    resolveExtractMode(element.getAttribute("extract")) ??
    resolveExtractMode(
      element.parentElement
        ?.closest("met-bibliography")
        ?.getAttribute("data-met-bibliography-extract"),
    ) ??
    "off"
  );
}

/** The extractor is only fetched once a reference actually has extraction
 * on and no server result to use: `extract` is `off` by default. */
let extractor: typeof extractReference | undefined;
let extractorRequested = false;
const extractorListeners = new Set<() => void>();

/** Called once the extractor has loaded, so cached metadata is re-read. */
export function onExtractorReady(listener: () => void): () => void {
  extractorListeners.add(listener);
  return () => extractorListeners.delete(listener);
}

function requestExtractor(): void {
  if (extractorRequested) return;
  extractorRequested = true;
  import("./referenceExtract").then(
    (module) => {
      extractor = module.extractReference;
      for (const listener of extractorListeners) listener();
    },
    () => {
      // Offline or blocked: authored metadata still stands; retry later.
      extractorRequested = false;
    },
  );
}

function extractedFor(
  element: HTMLElement,
  bodyText: string | undefined,
): { fields: ExtractedFields; issues: string[] } | undefined {
  if (!bodyText) return undefined;
  // The server's result stands for as long as the body is the one it read;
  // an edited body is extracted again here.
  const server = element.getAttribute(SERVER_EXTRACTED_ATTRIBUTE);
  if (server) {
    if (!serverBodies.has(element)) serverBodies.set(element, bodyText);
    if (serverBodies.get(element) === bodyText) {
      try {
        const parsed = JSON.parse(server) as {
          fields?: ExtractedFields;
          issues?: string[];
        };
        return { fields: parsed.fields ?? {}, issues: parsed.issues ?? [] };
      } catch {
        // A malformed attribute is ignored: extract on the client instead.
      }
    }
  }
  if (extractor) return extractor(bodyText);
  requestExtractor();
  return undefined;
}

const EXTRACTED_KEYS: ReadonlyArray<keyof ExtractedFields> = [
  "authors",
  "authorShort",
  "year",
  "yearSuffix",
  "title",
  "containerTitle",
  "volume",
  "issue",
  "pages",
  "doi",
  "url",
  "arxiv",
];

/** Explicit metadata always wins; extraction only fills the gaps, and a
 * disagreement on an identity-bearing field is reported, never resolved
 * in the extractor's favour. Mirrors bibextract.php supplement(). */
function supplementMetadata(
  explicit: ReferenceMetadata,
  extracted: { fields: ExtractedFields; issues: string[] },
): ReferenceMetadata {
  const merged: ReferenceMetadata = { ...explicit };
  const provenance: NonNullable<ReferenceMetadata["provenance"]> = {};
  const issues = [...extracted.issues];
  for (const key of EXTRACTED_KEYS) {
    const value = extracted.fields[key];
    if (!value) continue;
    const current = explicit[key];
    if (!current) {
      merged[key] = key === "doi" ? normalizeDoi(value) : value;
      provenance[key] = "extracted";
    } else if ((key === "year" || key === "volume") && current !== value) {
      issues.push(`conflict:${key}`);
    } else if (
      key === "doi" &&
      normalizeDoi(current)?.toLowerCase() !==
        normalizeDoi(value)?.toLowerCase()
    ) {
      issues.push("conflict:doi");
    }
  }
  if (Object.keys(provenance).length > 0) merged.provenance = provenance;
  if (issues.length > 0) merged.extractIssues = issues;
  return merged;
}

export function readReferenceMetadata(element: HTMLElement): ReferenceMetadata {
  const explicit = readExplicitMetadata(element);
  if (referenceExtractMode(element) === "off") return explicit;
  const extracted = extractedFor(element, explicit.bodyText);
  return extracted ? supplementMetadata(explicit, extracted) : explicit;
}

/** Only authored metadata: what a generated entry may be built from. */
export function explicitMetadata(
  metadata: ReferenceMetadata,
): ReferenceMetadata {
  if (!metadata.provenance) return metadata;
  const explicit: ReferenceMetadata = { ...metadata };
  for (const key of Object.keys(metadata.provenance) as Array<
    keyof ExtractedFields
  >) {
    delete explicit[key];
  }
  delete explicit.provenance;
  return explicit;
}

function yearLabel(metadata: ReferenceMetadata): string | undefined {
  const year = metadata.year;
  if (!year) return undefined;
  return `${year}${metadata.yearSuffix ?? ""}`;
}

/** One `authors` entry, structured as CSL names are. */
export type AuthorName = {
  family: string;
  given?: string;
  /** "von", "van der", "de" - lowercase words leading the family name. */
  particle?: string;
  suffix?: string;
  /** An institution (`{World Meteorological Organization}`) - never split. */
  literal?: string;
};

/**
 * `Family, Given[, Suffix]`, `{Institution}`, or a bare name (kept as a
 * literal: nothing is guessed about which part is the family name).
 */
export function parseAuthorName(entry: string): AuthorName {
  const value = entry.trim();
  const braced = /^\{(.+)\}$/su.exec(value);
  if (braced?.[1]) return { family: braced[1], literal: braced[1] };
  const [familyPart = "", given, ...suffix] = value
    .split(",")
    .map((part) => part.trim());
  if (!given) return { family: value, literal: value };
  const particle = /^((?:\p{Ll}+\s+)+)(.+)$/u.exec(familyPart);
  return {
    family: particle?.[2] ?? familyPart,
    given,
    ...(particle?.[1] ? { particle: particle[1].trim() } : {}),
    ...(suffix.filter(Boolean).length
      ? { suffix: suffix.filter(Boolean).join(", ") }
      : {}),
  };
}

/** The family name of one author entry, as a citation shows it. */
function familyName(author: string): string {
  const name = parseAuthorName(author);
  if (name.literal) return name.literal;
  return name.particle ? `${name.particle} ${name.family}` : name.family;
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
    const literal = /^\{(.+)\}$/su.exec(author)?.[1];
    if (literal) return literal;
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
  /** A member hidden inside a compressed range ("1–3" hides 2): read by
   * assistive technology and shown on keyboard focus, so every cited
   * entry stays reachable. Not part of the visible label. */
  rangeMember?: true;
  /** Visual-only punctuation (a range's dash) that assistive technology
   * skips - it reads the members instead. */
  presentational?: true;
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
  /**
   * Whether a reference belongs to a bibliography OTHER than the one that
   * governs this citation. Its number would be ambiguous (each
   * bibliography numbers from 1), so it is cited author-year instead.
   */
  isForeign?: (id: string) => boolean;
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
  const seen = new Set<string>();
  const numbered = references
    .filter((metadata) => !seen.has(metadata.id) && seen.add(metadata.id))
    .map((metadata) => ({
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
        // "1–3" on screen; "1, 2, 3" - three real links - for assistive
        // technology and keyboard focus.
        const members = known.slice(index + 1, end).flatMap((item) => [
          { ...text(", "), rangeMember: true as const },
          { ...link(String(item.n), item.id), rangeMember: true as const },
        ]);
        parts.push([
          link(String(start.n), start.id),
          ...members,
          { ...text(", "), rangeMember: true as const },
          { ...text("\u2013"), presentational: true as const },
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
  allReferences: readonly ReferenceMetadata[],
  options: CitationOptions,
): CitationPart[] {
  const mode = options.mode ?? "parenthetical";
  const superscript = options.style === "superscript";
  const [open, close] = superscript ? ["", ""] : ["[", "]"];
  const foreign = allReferences.filter((item) => options.isForeign?.(item.id));
  const references = allReferences.filter(
    (item) => !options.isForeign?.(item.id),
  );
  if (references.length === 0) {
    return authorYearParts(foreign, { ...options, style: "author-year" });
  }
  // References from another bibliography: author-year, after the numbers.
  const foreignParts = foreign.length
    ? [
        text(superscript ? " (" : "; "),
        ...authorYearParts(foreign, {
          ...options,
          mode: "bare",
          prefix: undefined,
          suffix: undefined,
        }),
        ...(superscript ? [text(")")] : []),
      ]
    : [];
  const numbers: CitationPart[] = [
    ...[
      text(`${open}${prefixText(options.prefix)}`),
      ...numericItems(references, options),
    ].map((part) =>
      superscript ? { ...part, superscript: true as const } : part,
    ),
    ...(superscript ? [] : foreignParts),
    ...[text(`${suffixText(options.suffix)}${close}`)].map((part) =>
      superscript ? { ...part, superscript: true as const } : part,
    ),
    ...(superscript ? foreignParts : []),
  ];
  if (mode === "author") {
    return proseJoin(
      groupByAuthor(allReferences, true).map((group) => [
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
      if (
        last?.kind === "text" &&
        last.superscript === part.superscript &&
        last.rangeMember === part.rangeMember &&
        last.presentational === part.presentational
      ) {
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
    // A lone superscript citation keeps its superscript: "text¹", never
    // "text1" on the line.
    const single = link(citationPartsText(parts), first.id);
    return [
      parts.every((part) => part.superscript)
        ? { ...single, superscript: true }
        : single,
    ];
  }
  return parts;
}

/** The visible label (range members are not part of it). */
export function citationPartsText(parts: readonly CitationPart[]): string {
  return parts
    .filter((part) => !part.rangeMember)
    .map((part) => part.value)
    .join("");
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
type ReferenceFallbackParts = {
  lead?: string;
  title?: string;
  container?: string;
  details?: string;
  doi?: string;
  doiUrl?: string;
  url?: string;
};

function referenceFallbackParts(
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
    doi: metadata.doi,
    doiUrl: metadata.doi ? doiUrl(metadata.doi) : undefined,
    url:
      !metadata.doi && metadata.url && isSafeUrl(metadata.url, false)
        ? metadata.url
        : undefined,
  };
}

/** Whether AUTHORED metadata can build an entry. Extracted fields never
 * count: extraction must not switch a manual reference to generated. */
export function hasGeneratedReference(metadata: ReferenceMetadata): boolean {
  const {
    lead,
    title,
    container,
    details,
    doiUrl: doi,
    url,
  } = referenceFallbackParts(explicitMetadata(metadata));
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

/** How the container (journal) and title of a generated entry are set. */
const CONTAINER_STYLES = ["italic", "plain", "bold"] as const;
export type ContainerStyle = (typeof CONTAINER_STYLES)[number];
const TITLE_STYLES = ["plain", "italic", "quoted"] as const;
export type TitleStyle = (typeof TITLE_STYLES)[number];

export const resolveContainerStyle = (value: unknown): ContainerStyle =>
  CONTAINER_STYLES.includes(value as ContainerStyle)
    ? (value as ContainerStyle)
    : "italic";

export const resolveTitleStyle = (value: unknown): TitleStyle =>
  TITLE_STYLES.includes(value as TitleStyle) ? (value as TitleStyle) : "plain";

/**
 * How a DOI is written in a generated entry; every form links to
 * https://doi.org. `url` (the default) is the form Crossref and DataCite
 * ask for and AMS, Copernicus and APA 7 print: "https://doi.org/10.x/y".
 * `doi`: "doi:10.x/y" (Chicago, older styles); `label`: "DOI: 10.x/y"
 * (Elsevier, Springer); `identifier`: "10.x/y"; `link`: the word "DOI";
 * `none` leaves it out.
 */
const DOI_STYLES = [
  "url",
  "doi",
  "label",
  "identifier",
  "link",
  "none",
] as const;
export type DoiStyle = (typeof DOI_STYLES)[number];

export const resolveDoiStyle = (value: unknown): DoiStyle =>
  DOI_STYLES.includes(value as DoiStyle) ? (value as DoiStyle) : "url";

/** Everything that shapes a generated entry's text, with the defaults
 * that reproduce the department's convention exactly. */
export type ReferencePresentation = {
  authorStyle?: AuthorStyle;
  authorConjunction?: AuthorConjunction;
  containerStyle?: ContainerStyle;
  titleStyle?: TitleStyle;
  doiStyle?: DoiStyle;
};

/**
 * One run of a generated entry: plain text (including separators and the
 * final period), an emphasised run (`i`/`b`), or a link. The ONE
 * formatter every surface renders from - the live component (DOM), the
 * preview (plain text) and the docs compiler (static HTML); the server
 * (component.php referenceSegments()) mirrors it, held to
 * tests/fixtures/bibliography/format.json.
 */
export type ReferenceSegment =
  | { kind: "text"; value: string }
  | { kind: "emphasis"; tag: "i" | "b"; value: string }
  | { kind: "link"; value: string; href: string };

export function referenceSegments(
  metadata: ReferenceMetadata,
  presentation: ReferencePresentation = {},
): ReferenceSegment[] {
  const parts = referenceFallbackParts(
    metadata,
    presentation.authorStyle ?? "meteo",
    presentation.authorConjunction ?? "and",
  );
  const segments: ReferenceSegment[] = [];
  const styled = (
    value: string,
    style: "plain" | "italic" | "bold" | "quoted",
  ): ReferenceSegment => {
    if (style === "italic") return { kind: "emphasis", tag: "i", value };
    if (style === "bold") return { kind: "emphasis", tag: "b", value };
    if (style === "quoted")
      return { kind: "text", value: `\u201C${value}\u201D` };
    return { kind: "text", value };
  };
  const push = (segment: ReferenceSegment, separator: string) => {
    if (segments.length > 0 && separator) {
      segments.push({ kind: "text", value: separator });
    }
    segments.push(segment);
  };
  if (parts.lead) push({ kind: "text", value: parts.lead }, "");
  if (parts.title) {
    push(styled(parts.title, presentation.titleStyle ?? "plain"), ": ");
  }
  if (parts.container) {
    push(
      styled(parts.container, presentation.containerStyle ?? "italic"),
      ", ",
    );
  }
  if (parts.details) push({ kind: "text", value: parts.details }, ", ");
  if (parts.doiUrl && parts.doi) {
    const doiStyle = presentation.doiStyle ?? "url";
    const href = parts.doiUrl;
    if (doiStyle === "label") {
      push({ kind: "text", value: "DOI: " }, ", ");
      segments.push({ kind: "link", value: parts.doi, href });
    } else if (doiStyle !== "none") {
      const value =
        doiStyle === "doi"
          ? `doi:${parts.doi}`
          : doiStyle === "identifier"
            ? parts.doi
            : doiStyle === "link"
              ? "DOI"
              : href;
      push({ kind: "link", value, href }, ", ");
    }
  } else if (parts.url) {
    push({ kind: "link", value: parts.url, href: parts.url }, ", ");
  }
  const last = segments[segments.length - 1];
  if (last && !/[.!?]$/u.test(last.value)) {
    segments.push({ kind: "text", value: "." });
  }
  // Adjacent text runs read as one (as an HTML parser builds them).
  const merged: ReferenceSegment[] = [];
  for (const segment of segments) {
    const previous = merged[merged.length - 1];
    if (segment.kind === "text" && previous?.kind === "text") {
      previous.value += segment.value;
    } else {
      merged.push({ ...segment });
    }
  }
  return merged;
}

export function formatReferenceFallback(
  metadata: ReferenceMetadata,
  authorStyle: AuthorStyle = "meteo",
  authorConjunction: AuthorConjunction = "and",
  presentation: Omit<
    ReferencePresentation,
    "authorStyle" | "authorConjunction"
  > = {},
): string {
  return referenceSegments(metadata, {
    ...presentation,
    authorStyle,
    authorConjunction,
  })
    .map((segment) => segment.value)
    .join("");
}
