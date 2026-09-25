import { getReferenceElement } from "./scholarRegistry";

/**
 * The bibliography-level `previews` switch (see Bibliography.tsx) that
 * turns hover/focus preview popovers on or off for every `<met-cite>`/
 * `<met-xref>` in that bibliography's own content scope - default `true`,
 * matching the per-citation `preview` prop's own default. Bibliography.tsx
 * writes this as `host.dataset.metBibliographyPreviews` (a plain string
 * "true"/"false", the same pattern its other collection-level settings -
 * numbered/actions/backlinks/density - already use for Reference.tsx to
 * read back), so this reads it the same way rather than introducing a
 * second mechanism.
 */
function readBibliographyPreviews(bibliography: Element | undefined): boolean {
  if (!(bibliography instanceof HTMLElement)) return true;
  return bibliography.dataset.metBibliographyPreviews !== "false";
}

/**
 * Whether hover/focus previews are enabled for a citation of the given
 * `<met-reference id="...">` - the reference's own owning
 * `<met-bibliography>` (its direct parent, the only supported bibliography
 * shape - see Bibliography.tsx's `<slot />`) already unambiguously
 * identifies which bibliography's `previews` setting governs it, so no
 * DOM-proximity heuristic is needed here the way `resolveScopePreviews`
 * below needs for a cross-reference. A reference with no bibliography
 * parent (a standalone `<met-reference>`, or one not yet found) defaults
 * to enabled, matching the bibliography-level default itself.
 */
export function isCitationPreviewEnabled(referenceId: string): boolean {
  const reference = getReferenceElement(referenceId);
  const parent = reference?.parentElement;
  if (parent?.localName !== "met-bibliography") return true;
  return readBibliographyPreviews(parent);
}

function elementDepth(element: Element): number {
  let depth = 0;
  for (
    let current: Element | null = element;
    current;
    current = current.parentElement
  ) {
    depth += 1;
  }
  return depth;
}

/**
 * The deepest (most specific) shared ancestor of two elements - `null` if
 * they don't share one (different documents/detached trees). Walks `a`'s
 * own ancestor chain into a `Set`, then walks up from `b` until it finds a
 * member of it - the first hit is necessarily the deepest, since `b`'s
 * walk visits its own ancestors nearest-first.
 */
function nearestCommonAncestor(a: Element, b: Element): Element | null {
  const ancestorsOfA = new Set<Element>();
  for (
    let current: Element | null = a;
    current;
    current = current.parentElement
  ) {
    ancestorsOfA.add(current);
  }
  for (
    let current: Element | null = b;
    current;
    current = current.parentElement
  ) {
    if (ancestorsOfA.has(current)) return current;
  }
  return null;
}

/**
 * Resolves which `<met-bibliography>` "controls" a given piece of content
 * (a `<met-xref>` host element) for the purpose of its `previews` setting -
 * a cross-reference's target (a figure, say) has no bibliography of its
 * own the way a citation's `<met-reference>` does (see
 * `isCitationPreviewEnabled` above), so this instead resolves the
 * bibliography whose own position in the document is structurally closest
 * to the xref itself: among every `<met-bibliography>` on the page, the
 * one whose nearest common ancestor with `host` is deepest (most
 * specific) is judged to "control" that local content scope - the same
 * general shape a real page has (a heading, a run of prose, one or more
 * figures, then a References section, possibly repeated per tab panel/
 * section) regardless of whatever container actually holds each of those
 * runs (a `<met-tab>` panel, a plain `<section>`, article chrome, ...).
 * Deliberately has no notion of tabs, sections, or any other specific
 * container type - it only ever asks "which bibliography and this xref
 * share the deepest common ancestor," which keeps multiple independent
 * bibliography scopes on one page (e.g. one per tab) from interfering
 * with each other without this module needing to know what's actually
 * separating them.
 */
export function resolveControllingBibliography(
  host: Element | undefined,
): HTMLElement | undefined {
  if (!host || typeof document === "undefined") return undefined;
  const bibliographies =
    document.querySelectorAll<HTMLElement>("met-bibliography");
  let best: HTMLElement | undefined;
  let bestDepth = -1;
  for (const bibliography of bibliographies) {
    const ancestor = nearestCommonAncestor(host, bibliography);
    if (!ancestor) continue;
    const depth = elementDepth(ancestor);
    if (depth > bestDepth) {
      bestDepth = depth;
      best = bibliography;
    }
  }
  return best;
}

/**
 * Whether hover/focus previews are enabled for a `<met-xref>` sitting at
 * `host` - resolves its controlling bibliography (see
 * `resolveControllingBibliography` above) and reads that bibliography's
 * `previews` setting; `true` (the shared default) when no controlling
 * bibliography can be resolved at all, e.g. a page with no bibliography
 * present yet.
 */
export function resolveXrefPreviewEnabled(host: Element | undefined): boolean {
  return readBibliographyPreviews(resolveControllingBibliography(host));
}
