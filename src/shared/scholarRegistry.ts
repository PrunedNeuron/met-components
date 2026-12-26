import { owningBibliography, referenceNumber } from "./bibliographySettings";
import { FIGURE_STATE_CHANGE_EVENT } from "./figureEvents";
import { documentAnchor } from "./fragment";
import {
  isOwnReferenceNode,
  onExtractorReady,
  parkedBodyHost,
  type ReferenceMetadata,
  readReferenceMetadata,
  setParkedBodyObserver,
} from "./referenceMetadata";
import { subscribeRuntimeConfig } from "./runtimeConfigState";

type Listener = () => void;

/**
 * The page's references and citations, kept current incrementally:
 *
 * - One document observer, scoped to scholarly elements (see
 *   isRelevantRecord), batches every change into one microtask.
 * - Metadata is parsed once per reference and re-read only for a
 *   reference a mutation actually touched; every other reference keeps
 *   the SAME metadata object, so consumers can compare by identity.
 * - Citations inside shadow roots (a figure caption, a card) register
 *   themselves (registerCitation), because no document query reaches
 *   them. Copies made for a lightbox or preview are marked
 *   `data-met-cite-instance="mirror"` and never count as citations.
 * - Numbers are computed once per bibliography per change.
 *
 * Consumers subscribe with a snapshot of exactly what they render
 * (citationSnapshot / referenceSnapshot), so an edit to one reference
 * re-renders only its own citations - not every citation on the page.
 */
const listeners = new Set<Listener>();
const figureListeners = new Set<Listener>();
const references = new Map<string, HTMLElement>();
const citations = new Map<string, HTMLElement[]>();
let metadataCache = new WeakMap<HTMLElement, ReferenceMetadata>();
const dirty = new Set<Element>();
const registeredCitations = new Set<HTMLElement>();
let numbers = new Map<Element, number | undefined>();
let observer: MutationObserver | undefined;
let version = 0;
let figureVersion = 0;
let syncQueued = false;
let figureNotifyQueued = false;

/** Copies of an authored citation (lightbox, preview) - never counted. */
export const CITATION_MIRROR_ATTRIBUTE = "data-met-cite-instance";
const isMirror = (element: Element) =>
  element.getAttribute(CITATION_MIRROR_ATTRIBUTE) === "mirror";

function documentOrder(a: Element, b: Element): number {
  if (a === b) return 0;
  const anchorA = documentAnchor(a);
  const anchorB = documentAnchor(b);
  if (anchorA === anchorB) {
    // Both inside the same component: light DOM before its shadow content.
    if (anchorA === a) return -1;
    if (anchorB === b) return 1;
    return a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING
      ? -1
      : 1;
  }
  return anchorA.compareDocumentPosition(anchorB) &
    Node.DOCUMENT_POSITION_FOLLOWING
    ? -1
    : 1;
}

function sync(): void {
  syncQueued = false;
  references.clear();
  citations.clear();
  numbers = new Map();
  for (const element of dirty) metadataCache.delete(element as HTMLElement);
  dirty.clear();
  for (const element of document.querySelectorAll<HTMLElement>(
    "met-reference[id]",
  )) {
    if (element.id && !references.has(element.id))
      references.set(element.id, element);
  }
  const cites = [
    ...document.querySelectorAll<HTMLElement>("met-cite[ref]"),
    ...[...registeredCitations].filter(
      (element) =>
        element.isConnected && element.getRootNode() instanceof ShadowRoot,
    ),
  ];
  if (registeredCitations.size > 0) cites.sort(documentOrder);
  for (const element of cites) {
    if (isMirror(element)) continue;
    // A multi-reference citation counts as a citation of each reference.
    for (const ref of new Set(parseCitationRefs(element.getAttribute("ref")))) {
      const list = citations.get(ref) ?? [];
      list.push(element);
      citations.set(ref, list);
    }
  }
  version += 1;
  for (const listener of listeners) listener();
}

/** The reference ids of a `<met-cite ref="...">`: one id, or several
 * separated by whitespace and/or commas. */
export function parseCitationRefs(value: string | null | undefined): string[] {
  return (value ?? "").split(/[\s,]+/).filter(Boolean);
}

function queueSync(): void {
  if (syncQueued) return;
  syncQueued = true;
  queueMicrotask(sync);
}

/**
 * A figure's descriptor (title, caption, image) changed - it fires on
 * mount and again once its image loads - or a grid's or table's title or
 * caption did. Only figure cross-references show
 * that data, so this notifies only them.
 */
export function queueFigureNotify(): void {
  if (figureNotifyQueued) return;
  figureNotifyQueued = true;
  queueMicrotask(() => {
    figureNotifyQueued = false;
    figureVersion += 1;
    for (const listener of figureListeners) listener();
  });
}

// met-bibliography is included: its settings (style, previews, extraction)
// change what its references' citations show.
const SCHOLAR_SELECTOR =
  "met-reference, met-cite, met-figure, wiki-figure, met-bibliography";

/** Figure grids and tables: a cross-reference shows their title, caption
 * and pictures, but nothing else here depends on them. */
const PREVIEWED_SELECTOR = "met-figure-grid, wiki-figure-grid, met-table";

/** Whether a node is a scholarly element itself or inside one - so an
 * unrelated mutation elsewhere on the page never triggers a resync. */
function isInScholarlyElement(node: Node): boolean {
  const element = node instanceof Element ? node : node.parentElement;
  return Boolean(element?.closest(SCHOLAR_SELECTOR));
}

/** An added or removed subtree matters if it is, sits in, or contains a
 * scholarly element. */
function isRelevantSubtree(node: Node): boolean {
  if (isInScholarlyElement(node)) return true;
  return (
    node instanceof Element && Boolean(node.querySelector(SCHOLAR_SELECTOR))
  );
}

/** Marks the reference a record touched (its attributes or body) so only
 * its metadata is read again. */
function markDirty(node: Node): void {
  const element = node instanceof Element ? node : node.parentElement;
  const reference = element?.closest("met-reference");
  if (reference) dirty.add(reference);
  // A bibliography's extraction setting changes all of its references.
  if (element?.localName === "met-bibliography") {
    for (const owned of element.querySelectorAll("met-reference")) {
      dirty.add(owned);
    }
  }
}

/** A reference's own rendering (its generated entry, the authored body it
 * parks while that shows) is not an edit of it. */
function isOwnRecord(record: MutationRecord): boolean {
  if (record.type === "childList") {
    const nodes = [...record.addedNodes, ...record.removedNodes];
    return nodes.length > 0 && nodes.every(isOwnReferenceNode);
  }
  return isOwnReferenceNode(record.target);
}

function isRelevantRecord(record: MutationRecord): boolean {
  if (isOwnRecord(record)) return false;
  if (
    record.type === "attributes" &&
    (record.target as Element).matches(PREVIEWED_SELECTOR)
  )
    queueFigureNotify();
  // An edit of a body a reference parked while its generated entry shows:
  // detached, yet still that reference's authored body.
  const parkedHost = parkedBodyHost(record.target);
  if (parkedHost) {
    dirty.add(parkedHost);
    return true;
  }
  // A childList record's target is the parent whose children changed -
  // for content added to <body> that is an ancestor of every scholarly
  // element, so only the added/removed nodes themselves are judged.
  if (record.type !== "childList") {
    if (!isInScholarlyElement(record.target)) return false;
    markDirty(record.target);
    return true;
  }
  let relevant = false;
  for (const node of record.addedNodes) {
    if (!isRelevantSubtree(node)) continue;
    relevant = true;
    // A moved or inserted reference may now inherit other settings.
    if (node instanceof Element) {
      if (node.localName === "met-reference") dirty.add(node);
      for (const reference of node.querySelectorAll("met-reference")) {
        dirty.add(reference);
      }
    }
  }
  // A removed node is detached already, so it cannot be inside one any
  // more - but its former parent (the target) may be.
  if (
    record.removedNodes.length > 0 &&
    (isInScholarlyElement(record.target) ||
      [...record.removedNodes].some(isRelevantSubtree))
  ) {
    relevant = true;
  }
  if (relevant) markDirty(record.target);
  return relevant;
}

function queueSyncIfRelevant(records: MutationRecord[]): void {
  let relevant = false;
  for (const record of records) {
    if (isRelevantRecord(record)) relevant = true;
  }
  if (relevant) queueSync();
}

/** Every attribute that changes a reference's metadata or display, a
 * citation's targets, a bibliography's settings or a figure xref. */
const OBSERVED_ATTRIBUTES = [
  "id",
  "ref",
  "author-short",
  "year",
  "year-suffix",
  "authors",
  "title",
  "tex",
  "display",
  "publication-title",
  "container-title",
  "volume",
  "issue",
  "pages",
  "doi",
  "url",
  "type",
  "bibtex-key",
  "publisher",
  "genre",
  "version",
  "processing-level",
  "related-url",
  "related-role",
  "related-label",
  "related-2-url",
  "related-2-role",
  "related-2-label",
  "related-3-url",
  "related-3-role",
  "related-3-label",
  "event-date",
  "event-place",
  "presentation",
  "editor",
  "isbn",
  "issn",
  "abstract",
  "language",
  "date",
  "arxiv",
  "pmid",
  "license",
  "keywords",
  "status",
  "number",
  // A link destination inside a reference body is extraction input.
  "href",
  "content-source",
  "author-style",
  "author-conjunction",
  "container-style",
  "title-style",
  "doi-style",
  "link-target",
  "profile",
  "extract",
  "data-met-extracted",
  "src",
  "caption",
  "images",
  "data-met-bibliography-previews",
  "data-met-bibliography-citation-style",
  "data-met-bibliography-content-source",
  "data-met-bibliography-author-style",
  "data-met-bibliography-author-conjunction",
  "data-met-bibliography-container-style",
  "data-met-bibliography-title-style",
  "data-met-bibliography-doi-style",
  "data-met-bibliography-link-target",
  "data-met-bibliography-extract",
  "data-met-bibliography-type-hint",
  "type-hint",
];

function ensureStarted(): void {
  if (observer || typeof document === "undefined") return;
  sync();
  observer = new MutationObserver(queueSyncIfRelevant);
  const options: MutationObserverInit = {
    subtree: true,
    childList: true,
    characterData: true,
    attributes: true,
    attributeFilter: OBSERVED_ATTRIBUTES,
  };
  observer.observe(document.documentElement, options);
  // A parked body is detached from the document, so the document
  // observer no longer sees it: observe its nodes directly.
  setParkedBodyObserver((_host, nodes) => {
    for (const node of nodes) observer?.observe(node, options);
  });
  // Site defaults (components.bibliography.*) reach standalone references
  // and their citations: every resolved record is read again.
  subscribeRuntimeConfig(() => {
    metadataCache = new WeakMap();
    queueSync();
  });
  document.addEventListener(FIGURE_STATE_CHANGE_EVENT, queueFigureNotify);
  // Metadata read before the extractor arrived lacks extracted fields.
  onExtractorReady(() => {
    metadataCache = new WeakMap();
    queueSync();
  });
}

/**
 * Runs a reference's own DOM writes (generated entry, branch switch) and
 * drops the mutation records they cause, so rendering never reads as an
 * edit: no re-extraction, no re-render loop. Records of genuine edits made
 * in the same task are kept.
 */
export function withOwnReferenceMutations(
  host: Element,
  write: () => void,
): void {
  write();
  if (!observer) return;
  const records = observer.takeRecords();
  const foreign = records.filter(
    (record) => !(host.contains(record.target) && isOwnRecord(record)),
  );
  if (foreign.length > 0) queueSyncIfRelevant(foreign);
}

export function subscribeScholarRegistry(listener: Listener): () => void {
  ensureStarted();
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function getScholarRegistryVersion(): number {
  ensureStarted();
  return version;
}

/** Subscribes to figure descriptor changes only (see queueFigureNotify). */
export function subscribeScholarFigures(listener: Listener): () => void {
  ensureStarted();
  figureListeners.add(listener);
  return () => figureListeners.delete(listener);
}

export function getScholarFigureVersion(): number {
  ensureStarted();
  return figureVersion;
}

/**
 * A citation in a shadow root announces itself (a document query cannot
 * see it). Returns the unregister function. Light-DOM citations may call
 * it too; they are found by the document query either way.
 */
export function registerCitation(element: HTMLElement): () => void {
  registeredCitations.add(element);
  if (observer) queueSync();
  return () => {
    registeredCitations.delete(element);
    if (observer) queueSync();
  };
}

export function getReferenceElement(id: string): HTMLElement | undefined {
  ensureStarted();
  return references.get(id);
}

export function getReferenceMetadata(
  id: string,
): ReferenceMetadata | undefined {
  const element = getReferenceElement(id);
  return element ? getElementMetadata(element) : undefined;
}

/** One reference element's metadata, read once per change to it. */
export function getElementMetadata(element: HTMLElement): ReferenceMetadata {
  ensureStarted();
  let metadata = metadataCache.get(element);
  if (!metadata) {
    metadata = readReferenceMetadata(element);
    metadataCache.set(element, metadata);
  }
  return metadata;
}

/**
 * A reference's 1-based number among its own bibliography's references
 * (document order, nested bibliographies excluded). Computed once per
 * bibliography per registry change.
 */
export function getReferenceNumber(element: Element): number | undefined {
  ensureStarted();
  if (numbers.has(element)) return numbers.get(element);
  const owner = owningBibliography(element);
  if (!owner) {
    numbers.set(element, undefined);
    return undefined;
  }
  // referenceNumber() for one, but numbering the whole bibliography in
  // one pass caches every sibling at once.
  let n = 0;
  for (const reference of owner.querySelectorAll("met-reference")) {
    if (owningBibliography(reference) !== owner) continue;
    n += 1;
    numbers.set(reference, n);
  }
  if (!numbers.has(element)) numbers.set(element, referenceNumber(element));
  return numbers.get(element);
}

export function getCitationElements(
  referenceId: string,
): readonly HTMLElement[] {
  ensureStarted();
  return citations.get(referenceId) ?? [];
}

const metadataSerials = new WeakMap<ReferenceMetadata, number>();
let nextSerial = 0;
const serialOf = (metadata: ReferenceMetadata | undefined) => {
  if (!metadata) return 0;
  let serial = metadataSerials.get(metadata);
  if (serial === undefined) {
    nextSerial += 1;
    serial = nextSerial;
    metadataSerials.set(metadata, serial);
  }
  return serial;
};

/**
 * Everything a citation of `ids` renders from, as one comparable string:
 * each reference's metadata identity, number and owning bibliography's
 * settings. Unchanged references keep their metadata object, so this
 * only changes when something the citation shows did.
 */
export function citationSnapshot(ids: readonly string[]): string {
  ensureStarted();
  return ids
    .map((id) => {
      const element = references.get(id);
      if (!element) return "-";
      const owner = owningBibliography(element);
      return `${serialOf(getReferenceMetadata(id))}.${getReferenceNumber(element) ?? ""}.${owner ? bibliographyKey(owner) : ""}`;
    })
    .join(" ");
}

/** The settings of a bibliography that citations of its entries show. */
function bibliographyKey(bibliography: HTMLElement): string {
  const data = bibliography.dataset;
  return `${data.metBibliographyCitationStyle ?? ""}/${data.metBibliographyPreviews ?? ""}/${data.metBibliographyContentSource ?? ""}/${data.metBibliographyAuthorStyle ?? ""}/${data.metBibliographyAuthorConjunction ?? ""}/${data.metBibliographyContainerStyle ?? ""}/${data.metBibliographyTitleStyle ?? ""}/${data.metBibliographyDoiStyle ?? ""}`;
}

const elementKeys = new WeakMap<Element, number>();
let nextElementKey = 0;
function elementKey(element: Element): number {
  let key = elementKeys.get(element);
  if (key === undefined) {
    nextElementKey += 1;
    key = nextElementKey;
    elementKeys.set(element, key);
  }
  return key;
}

/** What a reference renders from the registry: its metadata, number and
 * the citations that point at it. */
export function referenceSnapshot(element: HTMLElement | undefined): string {
  ensureStarted();
  if (!element) return "";
  const id = element.id;
  const cites = id ? (citations.get(id) ?? []) : [];
  // Element identity too: a citation replaced by another with the same id
  // must still re-render the reference (its backlink targets the element).
  return `${serialOf(getElementMetadata(element))}.${getReferenceNumber(element) ?? ""}.${cites.map((cite) => `${cite.id}#${elementKey(cite)}`).join(",")}`;
}

let citationSequence = 0;

/**
 * A citation's anchor for backlinks. An authored `id` is kept as is; a
 * generated one (`cite-<ref>-<n>`) follows the order citations upgrade in
 * and is NOT a permanent link target - author an `id` for that.
 */
export function ensureCitationId(
  element: HTMLElement,
  referenceId: string,
): string {
  if (element.id) return element.id;
  citationSequence += 1;
  const slug = referenceId.replace(/[^a-z0-9_-]+/gi, "-").replace(/^-|-$/g, "");
  element.id = `cite-${slug || "reference"}-${citationSequence}`;
  queueSync();
  return element.id;
}
