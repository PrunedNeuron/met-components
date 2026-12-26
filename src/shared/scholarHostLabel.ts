import { useEffect } from "react";
import { findDelimitedMath } from "./mathDelimiters.mjs";
import { NO_MATH_SELECTOR } from "./mathDetect";
import { mathSource, normalizeProse } from "./mathSource";
import { queueFigureNotify } from "./scholarRegistry";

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
    // Inside a rendered caption, the label is part of that figure's text.
    if (host.getRootNode() instanceof ShadowRoot) queueFigureNotify();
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
  return readableContent(root, false).text;
}

/** Preserve the eligibility of each run before discarding markup. A literal
 * code example must never become a formula in the flattened preview. */
export function readableContent(root: Node, collect = true) {
  let text = "";
  const matches: ReturnType<typeof findDelimitedMath> = [];
  function append(value: string, eligible: boolean) {
    if (!value) return;
    if (/^\s/u.test(value) && text && !text.endsWith(" ")) text += " ";
    const normalized = normalizeProse(value);
    if (collect && eligible) {
      for (const match of findDelimitedMath(normalized)) {
        matches.push({
          ...match,
          start: text.length + match.start,
          end: text.length + match.end,
        });
      }
    }
    text += normalized;
    if (/\s$/u.test(value) && text && !text.endsWith(" ")) text += " ";
  }
  function walk(node: Node, eligible: boolean) {
    let run = "";
    for (const child of node.childNodes) {
      if (child.nodeType === Node.TEXT_NODE) {
        run += child.textContent;
        continue;
      }
      if (!(child instanceof Element) || child.localName === "wbr") continue;
      if (child.localName === "br") {
        run += " ";
        continue;
      }
      append(run, eligible);
      run = "";
      const source = mathSource(child);
      const label = child.getAttribute(SCHOLAR_LABEL_ATTR);
      if (source !== undefined) append(source, eligible);
      else if (label !== null) append(label, false);
      else walk(child, eligible && !child.matches(NO_MATH_SELECTOR));
    }
    append(run, eligible);
  }
  walk(
    root,
    collect && !(root instanceof Element && root.closest(NO_MATH_SELECTOR)),
  );
  return { text: text.trimEnd(), matches };
}
