import { FIGURE_STATE_CHANGE_EVENT } from "./figureEvents";
import {
  type ReferenceMetadata,
  readReferenceMetadata,
} from "./referenceMetadata";

type Listener = () => void;

const listeners = new Set<Listener>();
const figureListeners = new Set<Listener>();
const references = new Map<string, HTMLElement>();
const citations = new Map<string, HTMLElement[]>();
// Parsed once per registry version, so every Cite of one reference shares
// one metadata object (stable across re-renders) instead of re-reading
// ~14 attributes and the text content on each render.
const metadataCache = new Map<HTMLElement, ReferenceMetadata>();
let observer: MutationObserver | undefined;
let version = 0;
let figureVersion = 0;
let syncQueued = false;
let figureNotifyQueued = false;

function sync(): void {
  syncQueued = false;
  references.clear();
  citations.clear();
  metadataCache.clear();
  for (const element of document.querySelectorAll<HTMLElement>(
    "met-reference[id]",
  )) {
    if (element.id && !references.has(element.id))
      references.set(element.id, element);
  }
  for (const element of document.querySelectorAll<HTMLElement>(
    "met-cite[ref]",
  )) {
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
 * mount and again once its image loads. Only figure cross-references show
 * that data, so this notifies only them: a full rescan here used to
 * re-render every citation and reference on the page per figure event.
 */
function queueFigureNotify(): void {
  if (figureNotifyQueued) return;
  figureNotifyQueued = true;
  queueMicrotask(() => {
    figureNotifyQueued = false;
    figureVersion += 1;
    for (const listener of figureListeners) listener();
  });
}

// met-figure/wiki-figure included alongside the citation/reference tags
// themselves: a figure xref target's title/caption/src feeds its preview
// (see Xref.tsx), so an attribute change directly on one still matters -
// not just met-reference/met-cite. met-bibliography is included too: its
// `previews` setting (see Bibliography.tsx/scholarBibliographyScope.ts)
// changing must re-render every Cite/Xref subscribed to this registry the
// same way a reference/citation attribute change already does - without
// this, Cite/Xref would only pick up a runtime previews="false"/"true"
// flip on some unrelated future re-render, not reactively.
const SCHOLAR_SELECTOR =
  "met-reference, met-cite, met-figure, wiki-figure, met-bibliography";

/** Whether a node is a scholarly element itself or inside one - so an
 * unrelated document mutation elsewhere on the page (a live counter,
 * streaming content, an unrelated app region, or an attribute matching
 * the filter below on some other element entirely) never triggers a full
 * registry rescan. */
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

function isRelevantRecord(record: MutationRecord): boolean {
  // A childList record's target is the parent whose children changed -
  // for content added to <body> that is an ancestor of every scholarly
  // element, so only the added/removed nodes themselves are judged.
  if (record.type !== "childList") return isInScholarlyElement(record.target);
  for (const node of record.addedNodes) {
    if (isRelevantSubtree(node)) return true;
  }
  // A removed node is detached already, so it cannot be inside one any
  // more - but its former parent (the target) may be.
  return (
    record.removedNodes.length > 0 &&
    (isInScholarlyElement(record.target) ||
      [...record.removedNodes].some(isRelevantSubtree))
  );
}

function queueSyncIfRelevant(records: MutationRecord[]): void {
  if (records.some(isRelevantRecord)) queueSync();
}

function ensureStarted(): void {
  if (observer || typeof document === "undefined") return;
  sync();
  observer = new MutationObserver(queueSyncIfRelevant);
  observer.observe(document.documentElement, {
    subtree: true,
    childList: true,
    characterData: true,
    attributes: true,
    attributeFilter: [
      "id",
      "ref",
      "author-short",
      "year",
      "year-suffix",
      "authors",
      "title",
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
      "content-source",
      "author-style",
      "author-conjunction",
      "src",
      "caption",
      "data-met-bibliography-previews",
      "data-met-bibliography-citation-style",
      "data-met-bibliography-content-source",
      "data-met-bibliography-author-style",
      "data-met-bibliography-author-conjunction",
    ],
  });
  document.addEventListener(FIGURE_STATE_CHANGE_EVENT, queueFigureNotify);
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

export function getReferenceElement(id: string): HTMLElement | undefined {
  ensureStarted();
  return references.get(id);
}

export function getReferenceMetadata(
  id: string,
): ReferenceMetadata | undefined {
  const element = getReferenceElement(id);
  if (!element) return undefined;
  let metadata = metadataCache.get(element);
  if (!metadata) {
    metadata = readReferenceMetadata(element);
    metadataCache.set(element, metadata);
  }
  return metadata;
}

export function getCitationElements(
  referenceId: string,
): readonly HTMLElement[] {
  ensureStarted();
  return citations.get(referenceId) ?? [];
}

let citationSequence = 0;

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
