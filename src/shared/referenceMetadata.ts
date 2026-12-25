import { version as RULES_VERSION } from "./bibliographyProfiles.json";
import { displayUrl, doiDisplayUrl, doiUrl, normalizeDoi } from "./doi";
import { type ExtractMode, resolveExtractMode } from "./extractMode";
import { normalizeProse } from "./mathSource";
import {
  type BodyModel,
  bodyFingerprint,
  bodySlice,
  buildBodyModel,
  domBodyPieces,
} from "./referenceBody";
import type { ExtractionResult, extractReference } from "./referenceExtract";
import { relatedLinks } from "./referenceRelated";
import {
  extractionContext,
  extractionHints,
  fold,
  missingRequired,
  profileType,
  RESOLVED_FIELDS,
  type ReferenceAnalysis,
  type ReferenceIssue,
  type ReferenceProvenance,
  reconstructionBlockers,
  residualRole,
  resolveFields,
  resolveTypeHint,
} from "./referenceResolve";

export { relatedLinks };

import { getRuntimeConfigOverride } from "./runtimeConfigState";
import { isSafeUrl } from "./urlSafety";

export { doiUrl, normalizeDoi };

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
  /** The kind of work within its type (`Dissertation`, `PhD thesis`). */
  genre?: string;
  /** Release of a dataset or software (`version`: `1.2`, `v3.0`). */
  version?: string;
  /** How far a dataset is processed (`processing-level`: `Level 2`). */
  processingLevel?: string;
  /** Related addresses, one per line: `role\tlabel\turl` (see relatedLinks()). */
  related?: string;
  /** Authored subset when the resolved collection includes inferred links. */
  explicitRelated?: string;
  /** When the event the work was given at took place. */
  eventDate?: string;
  /** Where it took place (`Bonn, Germany`, `online`). */
  eventPlace?: string;
  /** How the work was given (`oral presentation`, `poster`). */
  presentation?: string;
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
  /** Report or series number (`number`). */
  number?: string;
  /** Publication status in place of a year (`status`: `in press`, ...). */
  status?: string;
  /** The author list is not complete (`et al.` / a final `others` entry). */
  authorsIncomplete?: boolean;
  /** The reference says it is undated (`n.d.`). */
  undated?: boolean;
  /** What a citation calls an entry whose authors or year no rule reads. */
  openingName?: string;
  openingYear?: string;
  /** Plain-text form of the authoritative authored light-DOM body. */
  bodyText?: string;
  /** Fields with inferred values. Mixed links retain their authored subset. */
  provenance?: ReferenceProvenance;
  /** Extraction and resolution findings (resolved ones never block). */
  issues?: ReferenceIssue[];
  /** Present when the body was analysed: what extraction could not place. */
  analysis?: ReferenceAnalysis;
};

const CONTENT_SOURCES = ["auto", "manual", "generated", "enhanced"] as const;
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
  return referenceBodyModel(element).text || undefined;
}

/**
 * Authored body nodes a reference has set aside while it shows its
 * generated entry: detached, so a selection across the page can never copy
 * them, yet kept intact (attributes, formatting, state) to be put back the
 * moment the manual body is shown again.
 */
const parkedBodies = new WeakMap<Element, Node[]>();
/** Nodes showReferenceBranch() itself moved (parked or put back). */
const movedByBranch = new WeakSet<Node>();

/** Whether a mutation of `node` under `host` was the reference's own
 * branch switch (its generated entry, or authored nodes it parked or put
 * back) rather than an edit. */
export function isOwnReferenceNode(node: Node): boolean {
  if (movedByBranch.has(node)) {
    movedByBranch.delete(node);
    return true;
  }
  const element = node instanceof Element ? node : node.parentElement;
  return Boolean(element?.closest(`[${GENERATED_REFERENCE_ATTRIBUTE}]`));
}

/** Authored nodes in the document (anything but the generated entry). */
const liveAuthoredNodes = (element: Element) =>
  Array.from(element.childNodes).filter(
    (node) =>
      !(
        node instanceof Element &&
        node.hasAttribute(GENERATED_REFERENCE_ATTRIBUTE)
      ),
  );

/** Whether nodes carry content (a lone comment or blank text does not). */
const hasContent = (nodes: readonly Node[]) =>
  nodes.some(
    (node) =>
      node.nodeType !== Node.COMMENT_NODE &&
      (node.nodeType !== Node.TEXT_NODE || /\S/u.test(node.textContent ?? "")),
  );

/**
 * The authored body, wherever it currently is. Authored content in the
 * document wins over a parked body: while the generated entry shows, the
 * authored body is parked, so content that appears in the document is a
 * replacement written from outside (live edit, script) and supersedes it.
 */
function authoredBodyNodes(element: Element): Node[] {
  const live = liveAuthoredNodes(element);
  if (hasContent(live)) return live;
  return parkedBodies.get(element) ?? live;
}

/** Called with a reference's parked body, so edits made to the detached
 * nodes still reach the registry (scholarRegistry.ts observes them). */
let parkedBodyObserver: ((host: Element, nodes: Node[]) => void) | undefined;
export function setParkedBodyObserver(
  observe: (host: Element, nodes: Node[]) => void,
): void {
  parkedBodyObserver = observe;
}

/** The reference whose parked body holds `node`, if any. */
const parkedHosts = new WeakMap<Node, Element>();
export function parkedBodyHost(node: Node): Element | undefined {
  for (let current: Node | null = node; current; current = current.parentNode)
    if (parkedHosts.has(current)) return parkedHosts.get(current);
  return undefined;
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
  branch: "manual" | "enhanced" | "generated" | "empty",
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
    if (!hasContent(authored)) return;
    for (const node of authored) {
      movedByBranch.add(node);
      node.remove();
    }
    // While the generated entry shows, the authored body is parked, so
    // authored nodes in the document are a replacement body written from
    // outside (live edit, script): it supersedes the parked one.
    parkedBodies.set(element, authored);
    for (const node of authored) parkedHosts.set(node, element);
    parkedBodyObserver?.(element, authored);
    return;
  }
  for (const node of generated) node.remove();
  const parked = parkedBodies.get(element);
  if (parked) {
    parkedBodies.delete(element);
    for (const node of parked) parkedHosts.delete(node);
    // A replacement body is already in the document: the parked one is
    // superseded, never shown beside it.
    if (hasContent(liveAuthoredNodes(element))) return;
    for (const node of parked) movedByBranch.add(node);
    element.prepend(...parked);
  }
}

type ResolvedReferenceContent = "manual" | "enhanced" | "generated" | "empty";

export type ContentDecision = {
  content: ResolvedReferenceContent;
  /** Why an authored body was kept instead of a generated entry. */
  blockers: string[];
  /** What a generated entry carries over beyond its fields: text no field
   * holds, appended as written (`residual:*`). Diagnostics, never a
   * reason to keep the body. */
  notes?: string[];
};

/**
 * The metadata an export (BibTeX, RIS, CSL, structured data) may carry.
 * A generated entry has been checked against its body, so everything
 * extracted is exported. A manual or enhanced entry has not: its
 * extracted work type is only a guess from the shape of the body, so it
 * is left out and the export falls back to the type the explicit fields
 * imply. Authored attributes are always kept.
 */
export function exportableMetadata(
  metadata: ReferenceMetadata,
  content: ResolvedReferenceContent,
): ReferenceMetadata {
  if (content === "generated") return metadata;
  // Field by field: an extracted value is exported only when nothing
  // about it is unresolved; the extracted work type never (the entry was
  // not checked against the body, so the type is a guess).
  const doubtful = new Set<string>(
    (metadata.issues ?? [])
      .filter((issue) => !issue.resolved && issue.field)
      .map((issue) => issue.field as string),
  );
  const result: ReferenceMetadata = { ...metadata };
  for (const [field, source] of Object.entries(metadata.provenance ?? {})) {
    if (source === "extracted" && (field === "type" || doubtful.has(field)))
      delete result[field as keyof ReferenceMetadata];
  }
  if (metadata.provenance?.related) {
    if (metadata.explicitRelated) result.related = metadata.explicitRelated;
    else delete result.related;
  }
  return result;
}

/**
 * Which representation of a reference is shown - the ONE decision the
 * live entry, the preview, the docs compiler and the server
 * (bibresolve.php decideContent()) share:
 *
 * | content-source | no body        | body, analysed (`extract` on)        | body, not analysed           |
 * |----------------|----------------|--------------------------------------|------------------------------|
 * | `manual`       | metadata entry | body, exactly as authored            | body                         |
 * | `enhanced`     | metadata entry | body, recognised fields formatted    | body, fields formatted       |
 * | `auto`         | metadata entry | generated if reconstructable,        | body                         |
 * |                |                | else enhanced                        |                              |
 * | `generated`    | metadata entry | generated if reconstructable         | generated if the explicit    |
 * |                |                | (unresolved text blocks it), else    | metadata meets its type's    |
 * |                |                | enhanced                             | required fields, else body   |
 *
 * "Reconstructable": the type's required fields are present, no
 * unresolved ambiguity touches a field, and nothing of the body is left
 * unrepresented (unresolved text, other links, markup the entry would
 * lose). Text that restates the fields is `represented` (left out, it is
 * stated once); a short note no field holds is carried over (`residual`).
 * Without analysis `generated` trusts explicit metadata (the long-standing
 * metadata-first workflow) but never claims to have checked the body.
 * Enhancement never edits the body (referenceEnhance.ts).
 */
export function decideReferenceContent(
  metadata: ReferenceMetadata,
  presentation: ReferencePresentation & { contentSource: ContentSource },
  hasBody: boolean,
): ContentDecision {
  const { segments, shown, unplaced } = referenceEntry(metadata, presentation);
  const renderable = segments.length > 0;
  const source = presentation.contentSource;
  if (!hasBody)
    return { content: renderable ? "generated" : "empty", blockers: [] };
  if (source === "manual") return { content: "manual", blockers: [] };
  if (metadata.analysis) {
    // The entry is constructed from the fields, extracted or explicit
    // alike, unless that would misstate or lose something of the body
    // (blockers). A short note no field holds is carried over (notes).
    const found = reconstructionBlockers(metadata, shown, unplaced);
    // Unresolved text always blocks: the default never drops what the
    // author wrote, it shows the authored text (enhanced) instead.
    const blockers = [...found.blockers];
    const notes = [...found.notes];
    if (!renderable) blockers.push("empty-entry");
    const content =
      source === "enhanced"
        ? "enhanced"
        : blockers.length === 0
          ? "generated"
          : "enhanced";
    return { content, blockers, ...(notes.length > 0 ? { notes } : {}) };
  }
  if (source === "enhanced") return { content: "enhanced", blockers: [] };
  if (source === "auto")
    return { content: "manual", blockers: ["not-analysed"] };
  const blockers = missingRequired(metadata).map((field) => `missing:${field}`);
  if (!renderable) blockers.push("empty-entry");
  return { content: blockers.length === 0 ? "generated" : "manual", blockers };
}

const collapseWhitespace = (
  value: string | null | undefined,
): string | undefined => {
  const normalized = value && normalizeProse(value);
  return normalized || undefined;
};

/**
 * `authors` with a final `others` / `et al.` entry ("Wang, Y.; others",
 * BibTeX's `and others`): the names given, and that the list is incomplete.
 */
function splitIncompleteAuthors(value: string | undefined): {
  authors?: string;
  incomplete: boolean;
} {
  if (!value) return { incomplete: false };
  const entries = value
    .split(";")
    .map((entry) => entry.trim())
    .filter(Boolean);
  const last = entries[entries.length - 1];
  if (last && /^(?:others|et\s+al\.?)$/iu.test(last)) {
    entries.pop();
    return { authors: entries.join("; ") || undefined, incomplete: true };
  }
  return { authors: value, incomplete: false };
}

/**
 * The authored metadata attributes, read as they are - from a host
 * element, or from an attribute map (the docs compiler, the server's
 * component.php referenceRecord()).
 */
export function referenceRecordFromAttributes(
  attribute: (name: string) => string | null | undefined,
  id: string,
  bodyText?: string,
): ReferenceMetadata {
  const read = (name: string) => collapseWhitespace(attribute(name));
  const authors = splitIncompleteAuthors(read("authors"));
  return {
    id,
    authorShort: read("author-short"),
    year: read("year"),
    yearSuffix: read("year-suffix"),
    authors: authors.authors,
    ...(authors.incomplete ? { authorsIncomplete: true } : {}),
    status: read("status"),
    number: read("number"),
    title: read("publication-title"),
    containerTitle: read("container-title"),
    volume: read("volume"),
    issue: read("issue"),
    pages: read("pages"),
    doi: normalizeDoi(attribute("doi")),
    url: read("url"),
    type: read("type"),
    bibtexKey: read("bibtex-key"),
    publisher: read("publisher"),
    genre: read("genre"),
    version: read("version"),
    processingLevel: read("processing-level"),
    related: relatedAttributes(read),
    eventDate: read("event-date"),
    eventPlace: read("event-place"),
    presentation: read("presentation"),
    editor: read("editor"),
    isbn: read("isbn"),
    issn: read("issn"),
    abstract: read("abstract"),
    language: read("language"),
    date: read("date"),
    arxiv: read("arxiv"),
    pmid: read("pmid"),
    license: read("license"),
    keywords: read("keywords"),
    bodyText,
  };
}

const readExplicitMetadata = (element: HTMLElement, bodyText?: string) =>
  referenceRecordFromAttributes(
    (name) => element.getAttribute(name),
    element.id,
    bodyText,
  );

/** A stretch of the body with the letters and digits directly around it,
 * which locate it in the entry's text (placeInEntry()). */
function located(
  body: BodyModel,
  start: number,
  end: number,
): { text: string; before?: string; after?: string; occurrences: number } {
  const before = /[\p{L}\p{N}]*$/u.exec(bodySlice(body, 0, start))?.[0] ?? "";
  const after =
    /^[\p{L}\p{N}]*/u.exec(
      bodySlice(body, end, Number.POSITIVE_INFINITY),
    )?.[0] ?? "";
  const text = bodySlice(body, start, end);
  const needle = before + text.replace(/\s+/gu, " ").trim() + after;
  const whole = bodySlice(body, 0, Number.POSITIVE_INFINITY).replace(
    /\s+/gu,
    " ",
  );
  return {
    text,
    ...(before ? { before } : {}),
    ...(after ? { after } : {}),
    occurrences: matchesIn(whole, needle).length,
  };
}

/** Where `needle` stands as a whole run of letters and digits in `value`. */
function matchesIn(value: string, needle: string): number[] {
  const found: number[] = [];
  if (!needle) return found;
  let at = value.indexOf(needle);
  while (at >= 0) {
    const left = value[at - 1] ?? "";
    const right = value[at + needle.length] ?? "";
    if (!WORD_CHAR.test(left) && !WORD_CHAR.test(right)) found.push(at);
    at = value.indexOf(needle, at + 1);
  }
  return found;
}

/**
 * The resolved record of an analysed body: explicit attributes win,
 * extraction fills the gaps, and the analysis (residual, markup) is kept
 * for the reconstruction decision.
 */
export function resolveReferenceRecord(
  explicit: ReferenceMetadata,
  body: BodyModel,
  extraction: ExtractionResult,
): ReferenceMetadata {
  const resolved = resolveFields(explicit, extraction);
  resolved.analysis = {
    residual: extraction.residual,
    bodyFields: RESOLVED_FIELDS.filter((field) => {
      const value = (extraction.fields as Record<string, unknown>)[field];
      return typeof value === "string" && value !== "";
    }),
    spans: body.spans.map((span) => ({
      ...span,
      ...located(body, span.start, span.end),
    })),
    links: body.links.map((link) => ({
      href: link.href,
      ...located(body, link.start, link.end),
    })),
    ...(extraction.evidence.typeBasis
      ? { typeBasis: extraction.evidence.typeBasis }
      : {}),
  };
  return resolved;
}

/** The canonical body model of a reference's authored body. */
function referenceBodyModel(element: Element): BodyModel {
  return buildBodyModel(
    domBodyPieces(
      authoredBodyNodes(element).filter(
        (node) =>
          node.nodeType !== Node.COMMENT_NODE &&
          !(
            node instanceof Element &&
            node.hasAttribute(GENERATED_REFERENCE_ATTRIBUTE)
          ),
      ),
    ),
  );
}

/** The server's raw extraction (`data-met-extracted`) and the fingerprint
 * of the body model it read. */
const SERVER_EXTRACTED_ATTRIBUTE = "data-met-extracted";

/** A reference's extraction mode: its own `extract`, else its bibliography's. */
/** The entry's own `type-hint`, else its bibliography's. */
function referenceTypeHint(element: Element): string | undefined {
  return (
    resolveTypeHint(element.getAttribute("type-hint")) ??
    resolveTypeHint(
      element.parentElement
        ?.closest("met-bibliography")
        ?.getAttribute("data-met-bibliography-type-hint"),
    )
  );
}

function referenceExtractMode(element: Element): ExtractMode {
  return (
    resolveExtractMode(element.getAttribute("extract")) ??
    resolveExtractMode(
      element.parentElement
        ?.closest("met-bibliography")
        ?.getAttribute("data-met-bibliography-extract"),
    ) ??
    // A standalone reference: the site's runtime default, as on the server.
    resolveExtractMode(
      (
        getRuntimeConfigOverride()?.components?.bibliography as
          | { extract?: unknown }
          | undefined
      )?.extract,
    ) ??
    "auto"
  );
}

/** The extractor is only fetched once a reference actually has extraction
 * on and no server result to use. */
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

/** One extraction per reference per body: keyed by the body fingerprint,
 * so an attribute edit re-resolves without extracting again. */
const extractions = new WeakMap<
  Element,
  { fingerprint: string; result: ExtractionResult }
>();

function serverExtraction(
  element: Element,
  fingerprint: string,
): ExtractionResult | undefined {
  const raw = element.getAttribute(SERVER_EXTRACTED_ATTRIBUTE);
  if (!raw) return undefined;
  try {
    const parsed = JSON.parse(raw) as Partial<ExtractionResult> & {
      v?: number;
      fp?: string;
    };
    // Another rules version, another body (edited since), or the server
    // read the body differently: extract here instead.
    if (parsed.v !== RULES_VERSION || parsed.fp !== fingerprint)
      return undefined;
    return {
      fields: parsed.fields ?? {},
      issues: parsed.issues ?? [],
      residual: parsed.residual ?? [],
      evidence: parsed.evidence ?? {},
    };
  } catch {
    return undefined;
  }
}

function extractedFor(
  element: HTMLElement,
  body: BodyModel,
  explicit: ReferenceMetadata,
): ExtractionResult | undefined {
  if (!body.text) return undefined;
  // Keyed by everything the extraction read: the body, the rules and the
  // explicit metadata that informs segmentation - never by presentation.
  const hints = extractionHints(explicit, referenceTypeHint(element));
  const fingerprint = bodyFingerprint(
    body,
    RULES_VERSION,
    extractionContext(hints),
  );
  const cached = extractions.get(element);
  if (cached?.fingerprint === fingerprint) return cached.result;
  const result =
    serverExtraction(element, fingerprint) ?? extractor?.(body, { hints });
  if (!result) {
    requestExtractor();
    return undefined;
  }
  extractions.set(element, { fingerprint, result });
  return result;
}

/**
 * A reference's resolved record: explicit attributes, and - with
 * extraction on - what the authored body adds, field by field (explicit
 * always wins). Derived values (the citation label, the BibTeX key) are
 * computed from this record by their consumers, never stored.
 */
export function readReferenceMetadata(element: HTMLElement): ReferenceMetadata {
  const body = referenceBodyModel(element);
  const explicit = readExplicitMetadata(element, body.text || undefined);
  if (referenceExtractMode(element) === "off")
    return resolveFields(explicit, undefined);
  const extraction = extractedFor(element, body, explicit);
  if (!extraction) return resolveFields(explicit, undefined);
  return resolveReferenceRecord(explicit, body, extraction);
}

/** "2021a"; a status ("in press") or "n.d." when there is no year. */
function yearLabel(metadata: ReferenceMetadata): string | undefined {
  const year = metadata.year;
  if (!year) {
    if (metadata.status) return metadata.status;
    return metadata.undated ? "n.d." : undefined;
  }
  return `${year}${metadata.yearSuffix ?? ""}`;
}

/** The year a citation shows: an entry no rule reads has its opening year. */
const citationYear = (metadata: ReferenceMetadata): string | undefined =>
  yearLabel(metadata) ?? metadata.openingYear;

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
  incomplete = false,
): string | undefined {
  const formatted = splitAuthors(authors).map((author, index) => {
    // "…": names left out here; the gap keeps its place.
    if (author === "\u2026") return author;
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
  if (formatted.length === 0) return undefined;
  // An incomplete list is never joined as if it were complete; one whose
  // gap is shown in place ("…") already says so.
  if (incomplete && !formatted.includes("\u2026"))
    return `${formatted.join(", ")}, et al.`;
  return joinAuthors(formatted, conjunction);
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
  incomplete = false,
): string | undefined {
  const names = splitAuthors(authors)
    .filter((author) => author !== "\u2026")
    .map(familyName)
    .filter(Boolean);
  const [first, second] = names;
  if (!first) return undefined;
  // An incomplete list never reads as a complete one.
  if (incomplete) return `${first} et al.`;
  if (names.length === 1) return first;
  if (names.length === 2) return `${first} and ${second}`;
  return `${first} et al.`;
}

/** The author label a citation shows for a reference. */
function citationAuthor(metadata: ReferenceMetadata): string | undefined {
  return (
    metadata.authorShort ||
    deriveAuthorShort(metadata.authors, metadata.authorsIncomplete) ||
    metadata.openingName
  );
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
  "parenthetical" | "narrative" | "bare" | "author" | "year";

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
      group.items.map((item) => [link(citationYear(item) ?? item.id, item.id)]),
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
            link(citationYear(item) ?? item.id, item.id),
          );
        }
        if (!group.items.some((item) => citationYear(item))) {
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
      const firstYear = citationYear(first);
      const head =
        group.author && firstYear
          ? `${group.author}, ${firstYear}`
          : group.author || firstYear || first.id;
      return [
        link(head, first.id),
        ...rest.flatMap((item) => [
          text(", "),
          link(citationYear(item) ?? item.id, item.id),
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
const LINK_TARGETS = ["new-tab", "same-tab"] as const;
/** Where the links a reference renders open: a new tab unless asked. */
export type LinkTarget = (typeof LINK_TARGETS)[number];
export const resolveLinkTarget = (value: unknown): LinkTarget =>
  LINK_TARGETS.includes(value as LinkTarget)
    ? (value as LinkTarget)
    : "new-tab";

export type ReferencePresentation = {
  authorStyle?: AuthorStyle;
  authorConjunction?: AuthorConjunction;
  containerStyle?: ContainerStyle;
  titleStyle?: TitleStyle;
  doiStyle?: DoiStyle;
  /** Where rendered links open (`new-tab` by default). */
  linkTarget?: LinkTarget;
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
  | {
      kind: "emphasis";
      tag: "i" | "b" | "sub" | "sup" | "code";
      value: string;
      /** The field's own style around authored markup inside it. */
      outer?: "i" | "b";
    }
  | {
      kind: "link";
      value: string;
      href: string;
      /** The field's own style around a link on its text. */
      outer?: "i" | "b";
    };

export function referenceSegments(
  metadata: ReferenceMetadata,
  presentation: ReferencePresentation = {},
): ReferenceSegment[] {
  return referenceEntry(metadata, presentation).segments;
}

/**
 * The entry as shown: the formatted fields (referenceCoverage()), then
 * what extraction could not place in any field, as written - text, and a
 * left-over link or second DOI as a link - and the body's markup carried
 * onto the text it marks. `unplaced` lists markup that could not be
 * located there (a reason to keep the body). component.php
 * referenceSegments() mirrors this.
 */
function referenceEntry(
  metadata: ReferenceMetadata,
  presentation: ReferencePresentation = {},
): { segments: ReferenceSegment[]; shown: Set<string>; unplaced: string[] } {
  const { segments, shown } = referenceCoverage(metadata, presentation);
  if (segments.length === 0) return { segments, shown, unplaced: [] };
  const text = (value: string) => {
    const last = segments[segments.length - 1];
    if (last?.kind === "text") last.value += value;
    else segments.push({ kind: "text", value });
  };
  const hrefs = new Set(
    segments.flatMap((segment) =>
      segment.kind === "link" ? [segment.href] : [],
    ),
  );
  // Text no field holds goes before the entry's links (where it stood
  // in the body: a place after a publisher, a report kind), a left-over
  // link or second DOI after them; nothing is written twice.
  const seen = new Set<string>();
  // Text an attribute already states (an explicit volume the extractor
  // left over) is in the entry once.
  for (const field of RESOLVED_FIELDS) {
    const value = metadata[field];
    if (typeof value === "string" && field !== "type") seen.add(fold(value));
  }
  const words: string[] = [];
  const links: ReferenceSegment[] = [];
  for (const raw of metadata.analysis?.residual ?? []) {
    const part = raw.replace(/\s+/gu, " ").trim();
    if (!part || seen.has(fold(part))) continue;
    // Only what adds to the fields is carried over (residualRole()).
    if (
      !/^(?:link|url|doi):/u.test(part) &&
      residualRole(part, metadata) !== "supplementary"
    )
      continue;
    seen.add(fold(part));
    // A bare address left in the text is a link too.
    const link =
      /^(?:link|url):(.+)$/u.exec(part)?.[1] ??
      /^https?:\/\/\S+$/u.exec(part)?.[0]?.replace(/[.,;]+$/u, "");
    const doi = /^doi:(.+)$/u.exec(part)?.[1];
    const href = link ?? (doi ? doiUrl(doi) : undefined);
    if (href && (link ? isSafeUrl(link, false) : true)) {
      if (hrefs.has(href)) continue;
      hrefs.add(href);
      // A link on text the entry shows (a title linked to its page) stays
      // on that text.
      const label = link
        ? metadata.analysis?.links?.find(
            (candidate) =>
              candidate.href === link &&
              !/^(?:https?:\/\/|www\.|doi:|10\.\d)/iu.test(
                candidate.text.trim(),
              ),
          )
        : undefined;
      const labelText = label?.text.replace(/\s+/gu, " ").trim() ?? "";
      if (
        label &&
        (label.occurrences ?? 1) === 1 &&
        metadata.analysis?.links?.filter((other) => other.href === link)
          .length === 1 &&
        countInEntry(
          segments,
          (label.before ?? "") + labelText + (label.after ?? ""),
        ) === 1 &&
        placeInEntry(
          segments,
          label.text.replace(/\s+/gu, " ").trim(),
          label.before ?? "",
          label.after ?? "",
          (value, outer) => ({
            kind: "link",
            value,
            href: link as string,
            ...(outer ? { outer } : {}),
          }),
        )
      )
        continue;
      links.push({
        kind: "link",
        value: link ? displayUrl(link) : doiDisplayUrl(doi as string),
        href,
      });
    } else words.push(part);
  }
  const firstLink = segments.findIndex((segment) => segment.kind === "link");
  const lead = segments[firstLink - 1];
  const joined = words.map((word) => word.replace(/\.$/u, "")).join(", ");
  const last = segments[segments.length - 1];
  if (words.length > 0 && lead?.kind === "text" && lead.value.endsWith(", ")) {
    lead.value += `${joined}, `;
  } else if (
    words.length > 0 &&
    firstLink < 0 &&
    last?.kind === "text" &&
    // The entry's closing period, not an abbreviation's ("Phys.").
    /(?:[)\d]|\p{Ll}{3,})\.$/u.test(last.value)
  ) {
    last.value = `${last.value.slice(0, -1)}, ${joined}.`;
  } else {
    for (const word of words)
      text(` ${/[.!?]$/u.test(word) ? word : `${word}.`}`);
  }
  for (const link of links) {
    text(" ");
    segments.push(link);
    text(".");
  }
  const unplaced = placeMarkup(segments, metadata);
  return { segments, shown, unplaced };
}

const WORD_CHAR = /[\p{L}\p{N}]/u;

/** A text or field segment, which a body span may be placed in. */
function placeable(segment: ReferenceSegment): boolean {
  if (segment.kind === "link") return false;
  return !(
    segment.kind === "emphasis" &&
    (segment.outer || (segment.tag !== "i" && segment.tag !== "b"))
  );
}

/** How many times `needle` stands in the entry where a span could go. */
function countInEntry(segments: ReferenceSegment[], needle: string): number {
  return segments
    .filter(placeable)
    .reduce(
      (sum, segment) =>
        sum + matchesIn((segment as { value: string }).value, needle).length,
      0,
    );
}

/**
 * Wraps a stretch of the entry's text in place: `marked`, found with the
 * letters and digits around it (`before`, `after` - so "2" in "CO2" never
 * marks a year) in a text or field segment, becomes `make(value, outer)`
 * (outer: the field's own style). False when it has no place.
 */
function placeInEntry(
  segments: ReferenceSegment[],
  marked: string,
  before: string,
  after: string,
  make: (value: string, outer?: "i" | "b") => ReferenceSegment | undefined,
): boolean {
  const needle = before + marked + after;
  for (let k = 0; k < segments.length; k += 1) {
    const segment = segments[k] as ReferenceSegment;
    if (!placeable(segment)) continue;
    const value = segment.value;
    const outer =
      segment.kind === "emphasis" ? (segment.tag as "i" | "b") : undefined;
    const piece = make(marked, outer);
    if (!piece) continue;
    const at = matchesIn(value, needle)[0];
    if (at === undefined) continue;
    const start = at + before.length;
    const end = start + marked.length;
    const pieces: ReferenceSegment[] = [];
    if (start > 0) pieces.push({ ...segment, value: value.slice(0, start) });
    pieces.push(piece);
    if (end < value.length)
      pieces.push({ ...segment, value: value.slice(end) });
    segments.splice(k, 1, ...pieces);
    return true;
  }
  return false;
}

/**
 * Carries the body's markup onto the entry, in place (placeInEntry()).
 * Emphasis over a whole field is presentation, which the field's style
 * decides (title-style, container-style), not content; emphasis inside
 * text of the same style would not show. Returns `markup:<kind>` for
 * each span with no place.
 */
function placeMarkup(
  segments: ReferenceSegment[],
  metadata: ReferenceMetadata,
): string[] {
  const unplaced: string[] = [];
  const whole = new Set(
    [
      metadata.title?.replace(/\.+$/u, ""),
      metadata.containerTitle,
      metadata.volume,
      metadata.publisher,
    ]
      .filter((value): value is string => Boolean(value))
      .map(fold),
  );
  // Spans with the same text and surroundings are placed together, and
  // only when the body and the entry hold that text equally often: then
  // every copy carries the markup and none can be the wrong one.
  const groups = new Map<string, number>();
  for (const span of metadata.analysis?.spans ?? []) {
    const key = JSON.stringify([
      span.kind,
      span.text.replace(/\s+/gu, " ").trim(),
      span.before ?? "",
      span.after ?? "",
    ]);
    groups.set(key, (groups.get(key) ?? 0) + 1);
  }
  const entryCounts = new Map<string, number>();
  for (const span of metadata.analysis?.spans ?? []) {
    const marked = span.text.replace(/\s+/gu, " ").trim();
    const needle = (span.before ?? "") + marked + (span.after ?? "");
    if (!entryCounts.has(needle))
      entryCounts.set(needle, countInEntry(segments, needle));
  }
  for (const span of metadata.analysis?.spans ?? []) {
    const marked = span.text.replace(/\s+/gu, " ").trim();
    if (!marked) continue;
    if ((span.kind === "i" || span.kind === "b") && whole.has(fold(marked)))
      continue;
    const size =
      groups.get(
        JSON.stringify([
          span.kind,
          marked,
          span.before ?? "",
          span.after ?? "",
        ]),
      ) ?? 1;
    const needle = (span.before ?? "") + marked + (span.after ?? "");
    if (
      size !== (span.occurrences ?? size) ||
      size !== entryCounts.get(needle)
    ) {
      unplaced.push(`markup:${span.kind}`);
      continue;
    }
    const placed = placeInEntry(
      segments,
      marked,
      span.before ?? "",
      span.after ?? "",
      (value, outer) =>
        outer === span.kind
          ? undefined
          : {
              kind: "emphasis",
              tag: span.kind,
              value,
              ...(outer ? { outer } : {}),
            },
    );
    if (!placed) unplaced.push(`markup:${span.kind}`);
  }
  return unplaced;
}

/**
 * The generated entry and the record fields it shows (component.php
 * referenceSegments()'s `$shown`). Reconstruction compares this with the
 * fields the authored body held: every recognised field has a place in
 * the entry (a PMID, a full date, an arXiv id or landing page beside a
 * DOI, an issue without a volume), so one the formatter cannot show (an
 * unsafe URL) keeps the body.
 */
export function referenceCoverage(
  metadata: ReferenceMetadata,
  presentation: ReferencePresentation = {},
): { segments: ReferenceSegment[]; shown: Set<string> } {
  const shown = new Set<string>();
  const type = profileType(metadata.type);
  const authorStyle = presentation.authorStyle ?? "meteo";
  const conjunction = presentation.authorConjunction ?? "and";
  const containerStyle = presentation.containerStyle ?? "italic";
  const titleStyle = presentation.titleStyle ?? "plain";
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

  const authors =
    formatAuthors(
      metadata.authors,
      authorStyle,
      conjunction,
      metadata.authorsIncomplete,
    ) ?? metadata.authorShort;
  const year = yearLabel(metadata);
  const lead = [authors, year].filter(Boolean).join(", ");
  if (lead) push({ kind: "text", value: lead }, "");
  if (authors && metadata.authors) shown.add("authors");
  if (metadata.year) {
    shown.add("year");
    if (metadata.yearSuffix) shown.add("yearSuffix");
  }
  if (metadata.status) shown.add("status");
  // A date that is only a year is the year shown (a fuller one follows
  // the details).
  if (metadata.date && metadata.date === metadata.year) shown.add("date");

  const title = metadata.title?.replace(/\.+$/u, "");
  // A book is the container-level work: its title takes the container style.
  if (title) {
    push(styled(title, type === "book" ? containerStyle : titleStyle), ": ");
    shown.add("title");
  }

  const container = metadata.containerTitle;
  if (type === "incollection" && container) {
    const editors = formatAuthors(
      metadata.editor,
      authorStyle === "meteo" ? "initials-first" : authorStyle,
      conjunction,
    );
    push(
      {
        kind: "text",
        value: `In: ${editors ? `${editors} (${splitAuthors(metadata.editor).length > 1 ? "Eds." : "Ed."}), ` : ""}`,
      },
      ", ",
    );
    segments.push(styled(container, containerStyle));
    shown.add("containerTitle");
    if (editors) shown.add("editor");
  } else if (container) {
    const named =
      type === "techreport" && metadata.number
        ? `${container} ${metadata.number}`
        : container;
    push(styled(named, containerStyle), ", ");
    shown.add("containerTitle");
    if (named !== container) shown.add("number");
  }

  // "in press", "accepted": shown where the year does not already hold it.
  // "J. Atmos. Sci. (submitted)": a status qualifies the container it was
  // sent to; with none it closes the details ("..., University of
  // Leipzig, submitted").
  if (metadata.year && metadata.status && container)
    push({ kind: "text", value: `(${metadata.status})` }, " ");

  const details: string[] = [];
  if (type === "techreport" && metadata.number && !container) {
    details.push(`No. ${metadata.number}`);
    shown.add("number");
  }
  const volume =
    metadata.volume && metadata.issue
      ? `${metadata.volume}(${metadata.issue})`
      : metadata.volume;
  if (volume) {
    details.push(volume);
    shown.add("volume");
    if (metadata.issue) shown.add("issue");
  }
  // An issue without a volume, or a number outside a report: still a
  // locator of the work the entry names, written as such.
  const located = Boolean(title || container);
  if (metadata.issue && !metadata.volume && located) {
    details.push(`no. ${metadata.issue}`);
    shown.add("issue");
  }
  if (metadata.number && type !== "techreport" && located) {
    details.push(`No. ${metadata.number}`);
    shown.add("number");
  }
  if (metadata.pages) {
    details.push(metadata.pages.replace(/\.+$/u, ""));
    shown.add("pages");
  }
  if (metadata.editor && type !== "incollection") {
    const editors = formatAuthors(
      metadata.editor,
      authorStyle === "meteo" ? "initials-first" : authorStyle,
      conjunction,
    );
    if (editors) {
      details.push(
        `${editors} (${splitAuthors(metadata.editor).length > 1 ? "Eds." : "Ed."})`,
      );
      shown.add("editor");
    }
  }
  // "EMS Annual Meeting, 4–9 September 2022, Bonn, Germany, poster":
  // when, where and how the work was given follow the event's name.
  for (const field of ["eventDate", "eventPlace", "presentation"] as const) {
    const value = metadata[field];
    if (value) {
      details.push(value);
      shown.add(field);
    }
  }
  // "Dissertation, University of Leipzig": the kind of degree leads its
  // school.
  // "Version 1.2, Level 2": which release and product of a dataset.
  if (metadata.version) {
    details.push(versionLabel(metadata.version));
    shown.add("version");
  }
  // A level the title already states ("Level 0 data for: ...") is shown
  // there and not repeated.
  if (metadata.processingLevel) {
    if (
      !(metadata.title ?? "")
        .toLowerCase()
        .includes(metadata.processingLevel.toLowerCase())
    )
      details.push(metadata.processingLevel);
    shown.add("processingLevel");
  }
  if (metadata.genre) {
    details.push(metadata.genre);
    shown.add("genre");
  }
  if (metadata.publisher) {
    details.push(metadata.publisher);
    shown.add("publisher");
  }
  // A date with a month or day: the year leads the entry, the full date
  // follows the details.
  if (metadata.date && metadata.date !== metadata.year) {
    details.push(metadata.date);
    shown.add("date");
  }
  if (metadata.isbn) {
    details.push(`ISBN ${metadata.isbn}`);
    shown.add("isbn");
  }
  if (metadata.issn) {
    details.push(`ISSN ${metadata.issn}`);
    shown.add("issn");
  }
  if (metadata.year && metadata.status && !container)
    details.push(metadata.status);
  if (details.length > 0)
    push({ kind: "text", value: details.join(", ") }, ", ");

  const doi = metadata.doi;
  if (doi) {
    const doiStyle = presentation.doiStyle ?? "url";
    // `doi-style="none"` hides the DOI on purpose (exports keep it): a
    // presentation choice, not lost information.
    shown.add("doi");
    const href = doiUrl(doi);
    if (doiStyle === "label") {
      push({ kind: "text", value: "DOI: " }, ", ");
      segments.push({ kind: "link", value: doi, href });
    } else if (doiStyle !== "none") {
      const value =
        doiStyle === "doi"
          ? `doi:${doi}`
          : doiStyle === "identifier"
            ? doi
            : doiStyle === "link"
              ? "DOI"
              : doiDisplayUrl(doi);
      push({ kind: "link", value, href }, ", ");
    }
  } else if (metadata.url && isSafeUrl(metadata.url, false)) {
    push(
      { kind: "link", value: displayUrl(metadata.url), href: metadata.url },
      ", ",
    );
    shown.add("url");
  } else if (metadata.arxiv && /^[\w./-]+$/u.test(metadata.arxiv)) {
    push(
      {
        kind: "link",
        value: `arXiv:${metadata.arxiv}`,
        href: `https://arxiv.org/abs/${metadata.arxiv}`,
      },
      ", ",
    );
    shown.add("arxiv");
  }
  // Further identifiers beside the main one: a landing page beside a DOI,
  // an arXiv id beside either, a PubMed id.
  if (doi && metadata.url && isSafeUrl(metadata.url, false)) {
    push(
      { kind: "link", value: displayUrl(metadata.url), href: metadata.url },
      ", ",
    );
    shown.add("url");
  }
  if (
    (doi || shown.has("url")) &&
    !shown.has("arxiv") &&
    metadata.arxiv &&
    /^[\w./-]+$/u.test(metadata.arxiv)
  ) {
    push(
      {
        kind: "link",
        value: `arXiv:${metadata.arxiv}`,
        href: `https://arxiv.org/abs/${metadata.arxiv}`,
      },
      ", ",
    );
    shown.add("arxiv");
  }
  // "Data: https://...": what else the work comes with, labelled as
  // written.
  for (const link of relatedLinks(metadata)) {
    if (!isSafeUrl(link.url, false)) continue;
    // "Data: ..." - or "data are available at ...", as written.
    const joiner = /\s(?:at|from|on|in|via)$/iu.test(link.label) ? " " : ": ";
    push({ kind: "text", value: `${link.label}${joiner}` }, ", ");
    segments.push({
      kind: "link",
      value: displayUrl(link.url),
      href: link.url,
    });
    shown.add("related");
  }
  if (metadata.pmid && /^\d+$/u.test(metadata.pmid)) {
    push(
      {
        kind: "link",
        value: `PMID: ${metadata.pmid}`,
        href: `https://pubmed.ncbi.nlm.nih.gov/${metadata.pmid}/`,
      },
      ", ",
    );
    shown.add("pmid");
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
  return { segments: merged, shown };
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

/** "1.2" reads "Version 1.2"; "v1.2" or "Version 1.2" stays as written. */
function versionLabel(version: string): string {
  return /^\d/u.test(version) ? `Version ${version}` : version;
}

const RELATED_ROLE_NAMES = [
  "data",
  "code",
  "supplement",
  "preprint",
  "slides",
  "poster",
  "video",
] as const;
const RELATED_SLOTS = ["related", "related-2", "related-3"] as const;

/** `related-url`/`related-role`/`related-label` (and `related-2-*`,
 * `related-3-*`) as the record's `related` lines. */
function relatedAttributes(
  read: (name: string) => string | undefined,
): string | undefined {
  const lines = RELATED_SLOTS.flatMap((slot) => {
    const url = read(`${slot}-url`)?.trim();
    if (!url) return [];
    const role = (read(`${slot}-role`) ?? "").trim().toLowerCase();
    const known = (RELATED_ROLE_NAMES as readonly string[]).includes(role)
      ? role
      : "related";
    const label =
      read(`${slot}-label`)?.trim() ||
      known.charAt(0).toUpperCase() + known.slice(1);
    return [`${known}\t${label}\t${url}`];
  });
  return lines.length > 0 ? lines.join("\n") : undefined;
}
