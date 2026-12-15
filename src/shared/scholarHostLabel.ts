import { useEffect } from "react";
import { mathSource } from "./mathSource";

/**
 * The internal, generic mechanism every inline scholarly leaf component
 * (`<met-cite>`, `<met-xref>`, and any future one) uses to expose its own
 * resolved, readable label onto its OWN host element - not part of the
 * public API surface (no contract entry, no documented CSS part), purely
 * plumbing so something reading the LIGHT DOM (never the shadow DOM) can
 * recover a citation/cross-reference's visible text even though the
 * actual rendered label only exists inside that component's own shadow
 * root (`ScholarLink.tsx` renders it there, never as light-DOM text -
 * these components' host elements are typically authored/compiled empty,
 * `<met-cite ref="..." text="..."></met-cite>`).
 *
 * A plain HTML attribute, not a JS-only property: `extractReadableText()`
 * below (and anything else that needs this) must be able to recover it
 * from a detached read of the DOM tree, and a MutationObserver watching
 * for `attributes: true` is the only generic way to react to it changing
 * later (e.g. a citation's metadata resolving asynchronously after the
 * scholar registry syncs) without a bespoke event/callback wired between
 * every possible reader and every possible inline component.
 */
export const SCHOLAR_LABEL_ATTR = "data-met-label";

/**
 * Keeps `host`'s `data-met-label` attribute in sync with `label` - set
 * whenever `label` is a non-empty string, removed otherwise (an absent
 * label is not the same as an empty one; removing avoids a reader ever
 * treating a stale/empty attribute as "this element has resolved text").
 * Call from an inline scholarly leaf component (`Cite`/`Xref`) with its
 * own already-computed, final rendered label - never a formatting-
 * specific value - so a reader stays generic and never needs its own
 * copy of citation-formatting logic.
 */
export function useScholarHostLabel(
  host: HTMLElement | undefined,
  label: string | undefined,
): void {
  useEffect(() => {
    if (!host) return;
    if (label) {
      host.setAttribute(SCHOLAR_LABEL_ATTR, label);
    } else {
      host.removeAttribute(SCHOLAR_LABEL_ATTR);
    }
    return () => {
      host.removeAttribute(SCHOLAR_LABEL_ATTR);
    };
  }, [host, label]);
}

/**
 * Derives read-aloud-safe plain text from a real light-DOM subtree,
 * treating any descendant element carrying `data-met-label` (see
 * `useScholarHostLabel` above) as an opaque leaf whose resolved label
 * substitutes for its own (empty) light-DOM content, instead of
 * recursing into it - the fix for the label otherwise silently
 * disappearing, since a `<met-cite>`/`<met-xref>`'s real rendered text
 * lives only in its own shadow root, which this deliberately never
 * inspects (shared/useFigureCaptionBody.ts's own requirement). Never
 * duplicates citation/cross-reference formatting itself - it only reads
 * back the value those components already computed and published.
 */
export function extractReadableText(root: Node): string {
  const parts: string[] = [];
  const walk = (node: Node): void => {
    if (node.nodeType === Node.TEXT_NODE) {
      parts.push(node.textContent ?? "");
      return;
    }
    if (node.nodeType !== Node.ELEMENT_NODE) return;
    const element = node as Element;
    const label =
      mathSource(element) ?? element.getAttribute(SCHOLAR_LABEL_ATTR);
    if (label !== null) {
      parts.push(label);
      return;
    }
    for (const child of Array.from(node.childNodes)) {
      walk(child);
    }
  };
  for (const child of Array.from(root.childNodes)) {
    walk(child);
  }
  return parts.join("").replace(/\s+/g, " ").trim();
}
