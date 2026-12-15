/**
 * Enhanced rendering (`content-source="enhanced"`, and the automatic
 * fallback when a faithful generated entry cannot be established): the
 * authored body is shown with its wording, order, punctuation and markup
 * intact, and only confidently recognised spans gain field formatting - the
 * container (journal, proceedings) in the entry's container style, and a
 * bare `doi:` identifier as a link.
 *
 * Enhancement is a VIEW of the canonical body, never an edit of it: every
 * wrapper carries `data-met-enhanced`, which the body reader
 * (referenceBody.ts domBodyPieces()) looks through, so extraction, the
 * fingerprint and switching back to another rendering see the body exactly
 * as authored. Applying it twice changes nothing.
 *
 * MIRRORED by component.php enhanceReferenceHtml() (server rendering, no
 * JavaScript); both read referenceEnhancements() / enhancements().
 */
import { doiUrl, normalizeDoi, trimIdentifier } from "./doi";
import type { ResolvableRecord } from "./referenceResolve";

const ENHANCED_ATTRIBUTE = "data-met-enhanced";

export type Enhancement =
  | { kind: "container"; text: string; tag: "i" | "b" }
  | { kind: "doi"; text: string; href: string };

const WORD = /[\p{L}\p{N}]/u;

/** Whole-word occurrences of `needle` in `text` (UTF-16 offsets). */
export function occurrences(text: string, needle: string): number[] {
  const found: number[] = [];
  if (!needle) return found;
  let at = text.indexOf(needle);
  while (at >= 0) {
    const before = text.slice(Math.max(0, at - 2), at);
    const after = text.slice(at + needle.length, at + needle.length + 2);
    if (
      !WORD.test(Array.from(before).at(-1) ?? "") &&
      !WORD.test(Array.from(after)[0] ?? "")
    )
      found.push(at);
    at = text.indexOf(needle, at + 1);
  }
  return found;
}

/** A bare `doi:` and everything up to whitespace; trimIdentifier() then
 * gives back sentence punctuation and an unpartnered bracket. */
const BARE_DOI = /\bdoi:\s*(10\.\d{4,9}\/[^\s"]+)/giu;

/**
 * What can safely be enhanced in a body's plain text: the container where
 * it stands exactly once, outside the located work title (as resolved, or
 * as the body wrote it when an attribute corrected it), and bare `doi:`
 * identifiers. Text that is not
 * unique, or that the body does not contain, is left alone.
 */
export function referenceEnhancements(
  bodyText: string,
  record: Pick<ResolvableRecord, "title" | "containerTitle" | "issues">,
  containerStyle: string,
): Enhancement[] {
  const found: Enhancement[] = [];
  const tag =
    containerStyle === "italic" ? "i" : containerStyle === "bold" ? "b" : null;
  if (tag) {
    const candidates = [
      record.containerTitle,
      ...(record.issues ?? [])
        .filter((issue) => issue.field === "containerTitle" && issue.detail)
        .map((issue) => issue.detail),
    ];
    // A unique occurrence alone does not make text the container: it must
    // stand outside the work title, which must itself be located.
    const title = record.title?.trim() ?? "";
    const titleSpans = occurrences(bodyText, title).map(
      (at) => [at, at + title.length] as const,
    );
    for (const raw of candidates) {
      // "J. Hydrometeor." keeps its abbreviation point; a closing comma
      // or period of the sentence is not part of it.
      const text = raw?.trim();
      const at = text ? occurrences(bodyText, text) : [];
      const start = at[0] ?? -1;
      if (
        text &&
        text.length >= 3 &&
        at.length === 1 &&
        titleSpans.length > 0 &&
        titleSpans.every(
          ([from, to]) => start + text.length <= from || start >= to,
        )
      ) {
        found.push({ kind: "container", text, tag });
        break;
      }
    }
  }
  for (const match of bodyText.matchAll(BARE_DOI)) {
    const raw = match[1] ?? "";
    const kept = trimIdentifier(raw);
    const doi = /^10\.\d{4,9}\/./u.test(kept) ? normalizeDoi(kept) : undefined;
    // The link covers `doi:` and the identifier; what was trimmed stays
    // authored text outside it.
    const text = match[0].slice(
      0,
      match[0].length - (raw.length - kept.length),
    );
    if (doi) found.push({ kind: "doi", text, href: doiUrl(doi) });
  }
  return found;
}

/** Elements whose text is never enhanced: already linked or formatted,
 * code, or an enhancement itself. */
export const ENHANCE_SKIP = new Set([
  "a",
  "i",
  "em",
  "cite",
  "b",
  "strong",
  "code",
  "tt",
  "kbd",
  "sub",
  "sup",
  "script",
  "style",
]);

function eligible(node: Text, root: Element): boolean {
  for (let el = node.parentElement; el && el !== root; el = el.parentElement) {
    if (ENHANCE_SKIP.has(el.localName) || el.hasAttribute(ENHANCED_ATTRIBUTE))
      return false;
    if (el.hasAttribute("data-met-reference-generated")) return false;
  }
  return true;
}

/** Applies `enhancements` to the authored nodes under `root`, in place and
 * idempotently. A span is wrapped only when it lies inside one eligible
 * text node; anything else stays as authored. */
export function applyEnhancements(
  root: Element,
  enhancements: readonly Enhancement[],
): void {
  if (enhancements.length === 0) return;
  const doc = root.ownerDocument;
  for (const enhancement of enhancements) {
    const walker = doc.createTreeWalker(root, NodeFilter.SHOW_TEXT);
    let target: { node: Text; at: number } | undefined;
    for (
      let node = walker.nextNode() as Text | null;
      node;
      node = walker.nextNode() as Text | null
    ) {
      if (!eligible(node, root)) continue;
      const at = occurrences(node.data, enhancement.text)[0];
      if (at !== undefined) {
        target = { node, at };
        break;
      }
    }
    if (!target) continue;
    const middle = target.node.splitText(target.at);
    middle.splitText(enhancement.text.length);
    const wrapper =
      enhancement.kind === "doi"
        ? Object.assign(doc.createElement("a"), { href: enhancement.href })
        : doc.createElement(enhancement.tag);
    wrapper.setAttribute(ENHANCED_ATTRIBUTE, enhancement.kind);
    middle.replaceWith(wrapper);
    wrapper.append(middle);
  }
}

/** Removes every enhancement under `root`, restoring the authored text
 * nodes (another rendering is about to show the body as written). */
export function removeEnhancements(root: Element): void {
  for (const wrapper of Array.from(
    root.querySelectorAll(`[${ENHANCED_ATTRIBUTE}]`),
  )) {
    const parent = wrapper.parentNode;
    wrapper.replaceWith(...Array.from(wrapper.childNodes));
    parent?.normalize();
  }
}

/** What each root shows: the enhancements asked for and the wrappers
 * that applying them produced, so an unchanged view is left alone. */
const shownEnhancements = new WeakMap<
  Element,
  { key: string; wrappers: string }
>();

/** The enhancement wrappers under `root`, in document order: kind,
 * target and text of each. An enhancement whose text is absent is never
 * applied, so this - not the request - is what "already shown" means. */
const wrapperSignature = (root: Element): string =>
  JSON.stringify(
    Array.from(root.querySelectorAll(`[${ENHANCED_ATTRIBUTE}]`), (el) => [
      el.getAttribute(ENHANCED_ATTRIBUTE),
      el.localName,
      el.getAttribute("href"),
      el.textContent,
    ]),
  );

/**
 * Makes `root` show exactly `enhancements` (none: the body as written).
 * Touches the DOM only when what it shows differs from what applying
 * them produced last time: a wrapper removed, edited, duplicated or
 * stale - even while others remain - rebuilds them all; an unchanged
 * reference is never rewritten, so it never feeds the mutation observers
 * that re-render it.
 */
export function reconcileEnhancements(
  root: Element,
  enhancements: readonly Enhancement[],
): void {
  const key = JSON.stringify(enhancements);
  const shown = shownEnhancements.get(root);
  const current = wrapperSignature(root);
  if (shown?.key === key && shown.wrappers === current) return;
  if (current !== "[]") removeEnhancements(root);
  applyEnhancements(root, enhancements);
  shownEnhancements.set(root, { key, wrappers: wrapperSignature(root) });
}
