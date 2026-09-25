import { FIGURE_STATE_CHANGE_EVENT } from "./figureEvents";
import {
  type ReferenceMetadata,
  readReferenceMetadata,
} from "./referenceMetadata";

type Listener = () => void;

const listeners = new Set<Listener>();
const references = new Map<string, HTMLElement>();
const citations = new Map<string, HTMLElement[]>();
let observer: MutationObserver | undefined;
let version = 0;
let syncQueued = false;

function sync(): void {
  syncQueued = false;
  references.clear();
  citations.clear();
  for (const element of document.querySelectorAll<HTMLElement>(
    "met-reference[id]",
  )) {
    if (element.id && !references.has(element.id))
      references.set(element.id, element);
  }
  for (const element of document.querySelectorAll<HTMLElement>(
    "met-cite[ref]",
  )) {
    const ref = element.getAttribute("ref")?.trim();
    if (!ref) continue;
    const list = citations.get(ref) ?? [];
    list.push(element);
    citations.set(ref, list);
  }
  version += 1;
  for (const listener of listeners) listener();
}

function queueSync(): void {
  if (syncQueued) return;
  syncQueued = true;
  queueMicrotask(sync);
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

/** Whether a mutation record's target/added/removed node is a scholarly
 * element itself, inside one, or (for a removed/added subtree) contains
 * one - so an unrelated document mutation elsewhere on the page (a live
 * counter, streaming content, an unrelated app region, or an attribute
 * matching the filter below on some other element entirely) never
 * triggers a full registry rescan. */
function isRelevantNode(node: Node): boolean {
  const element = node instanceof Element ? node : node.parentElement;
  if (!element) return false;
  return (
    element.matches(SCHOLAR_SELECTOR) ||
    Boolean(element.closest(SCHOLAR_SELECTOR)) ||
    Boolean(element.querySelector(SCHOLAR_SELECTOR))
  );
}

function queueSyncIfRelevant(records: MutationRecord[]): void {
  for (const record of records) {
    if (isRelevantNode(record.target)) {
      queueSync();
      return;
    }
    for (const node of [...record.addedNodes, ...record.removedNodes]) {
      if (isRelevantNode(node)) {
        queueSync();
        return;
      }
    }
  }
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
      "src",
      "caption",
      "data-met-bibliography-previews",
    ],
  });
  document.addEventListener(FIGURE_STATE_CHANGE_EVENT, queueSync);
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

export function getReferenceElement(id: string): HTMLElement | undefined {
  ensureStarted();
  return references.get(id);
}

export function getReferenceMetadata(
  id: string,
): ReferenceMetadata | undefined {
  const element = getReferenceElement(id);
  return element ? readReferenceMetadata(element) : undefined;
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
