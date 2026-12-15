// The DOM half of the rich-text pipeline - sanitizing, URL auto-linking,
// math typesetting - with no React dependency, so light-DOM components
// (`<met-table>`) can load it on demand without pulling in React. The
// React `RichText` component lives in RichText.tsx and re-exports this.
import DOMPurify from "dompurify";
import { LinkifyIt } from "linkify-it";
import { ensureCopyMathAsTexListener } from "./copyableMath";
import { findDelimitedMath } from "./mathDelimiters.mjs";
import { NO_MATH_SELECTOR } from "./mathDetect";
import { protectComparisons } from "./mathSource";
import { adoptIntoShadowRoot, updateSheet } from "./stylesheets";

// Registered once at module load - one document-level listener covers
// every caption/math instance regardless of which shadow root it's in.
ensureCopyMathAsTexListener();

/**
 * Captions/titles are hand-typed by wiki authors with edit rights, the
 * same trust level this project uses for raw HTML elsewhere (syntax.php's
 * attribute passthrough). DOMPurify here is defense-in-depth against
 * accidental issues (a stray unescaped "<", an unintended pasted snippet),
 * not a hostile-author threat model. The allowlist covers links, basic
 * inline formatting, and inline icons (raster or vector) - nothing that
 * can execute script or navigate via a non-http(s) scheme.
 */

/**
 * Shared rich-text pipeline - sanitizing untrusted string HTML, enhancing
 * already-parsed trusted DOM, URL auto-linking, and MathJax/KaTeX math with
 * copy-as-LaTeX. Owned here (not by captions): `RichCaption` (title +
 * caption composition) and every other string-backed rich surface render
 * through `RichText`, and server-rendered DOM that must stay exactly as it
 * is - `<met-table>` cells - goes through `enhanceRichDom`.
 */

const ALLOWED_TAGS = [
  "a",
  "strong",
  "b",
  "em",
  "i",
  "u",
  "span",
  "br",
  "code",
  "pre",
  "kbd",
  "samp",
  "wbr",
  "sub",
  "sup",
  "small",
  "img",
  "svg",
  "path",
  "circle",
  "rect",
  "line",
  "polyline",
  "polygon",
  "g",
  // Scholarly inline elements: a caption may cite a reference or point at
  // a figure. Their attributes are validated below (SCHOLARLY_ATTRIBUTES).
  "met-cite",
  "met-xref",
];

/**
 * The only attributes a `<met-cite>`/`<met-xref>` may carry in sanitized
 * rich text, each with the value shape it must have. Anything else - and
 * any of these on another element - is dropped.
 */
const ID_LIST = /^[A-Za-z][\w:.-]*(?:[\s,]+[A-Za-z][\w:.-]*)*$/;
const ID = /^[A-Za-z][\w:.-]*$/;
const SCHOLARLY_ATTRIBUTES: Record<string, Record<string, RegExp>> = {
  "met-cite": {
    ref: ID_LIST,
    scope: ID,
    mode: /^(?:parenthetical|narrative|bare|author|year)$/,
    collapse: /^(?:auto|none)$/,
    preview: /^(?:true|false)$/,
    text: /^[^<>]{0,300}$/,
    prenote: /^[^<>]{0,120}$/,
    postnote: /^[^<>]{0,120}$/,
    "data-met-cite-instance": /^mirror$/,
  },
  "met-xref": {
    target: ID,
    format: /^(?:full|short|number|auto)$/,
    preview: /^(?:true|false)$/,
    text: /^[^<>]{0,300}$/,
  },
};
const SCHOLARLY_ATTRIBUTE_NAMES = new Set(
  Object.values(SCHOLARLY_ATTRIBUTES).flatMap((rules) => Object.keys(rules)),
);

const ALLOWED_ATTR = [
  "href",
  "target",
  "rel",
  "class",
  "style",
  "src",
  "alt",
  "title",
  "width",
  "height",
  "viewBox",
  "fill",
  "stroke",
  "stroke-width",
  "d",
  "cx",
  "cy",
  "r",
  "x",
  "y",
  "x1",
  "y1",
  "x2",
  "y2",
  "points",
  ...SCHOLARLY_ATTRIBUTE_NAMES,
];

// Force any explicit target="_blank" link to also carry
// rel="noopener noreferrer" - prevents reverse-tabnabbing, a well-known
// gap when authors add target="_blank" by hand without knowing to pair it
// with rel. This does not change same-tab links, which stay same-tab.
DOMPurify.addHook("afterSanitizeAttributes", (node) => {
  if (node.tagName === "A" && node.getAttribute("target") === "_blank") {
    node.setAttribute("rel", "noopener noreferrer");
  }
});

DOMPurify.addHook("uponSanitizeAttribute", (node, data) => {
  const rules = SCHOLARLY_ATTRIBUTES[node.localName];
  if (rules) {
    // On a scholarly element: only its own attributes, in their shape.
    const rule = rules[data.attrName];
    data.keepAttr = Boolean(rule?.test(data.attrValue.trim()));
    return;
  }
  // `target` belongs to links as well; every other scholarly attribute
  // means nothing on an ordinary element.
  if (
    data.attrName !== "target" &&
    SCHOLARLY_ATTRIBUTE_NAMES.has(data.attrName)
  ) {
    data.keepAttr = false;
  }
});

/** Read-only projection. Sanitized nodes stay detached and are never mounted. */
export function previewFragment(html: string): DocumentFragment {
  return (
    DOMPurify.sanitize(protectComparisons(html), {
      ALLOWED_TAGS,
      ALLOWED_ATTR,
      RETURN_DOM_FRAGMENT: true,
    }) ?? document.createDocumentFragment()
  );
}

/** Set while sanitizing a mirror (a lightbox's copy of a caption). */
let markMirrors = false;
DOMPurify.addHook("afterSanitizeElements", (node) => {
  if (node instanceof Element && node.hasAttribute("contenteditable"))
    node.setAttribute("data-no-math", "");
  if (markMirrors && node instanceof Element && node.localName === "met-cite") {
    node.setAttribute("data-met-cite-instance", "mirror");
    // One live preview per citation: the copy shows its label only.
    node.setAttribute("preview", "false");
  }
});

/**
 * @param options.mirror - the HTML is a second rendering of a caption that
 *   is already on the page (a lightbox): its citations are marked as
 *   mirrors, so they are not counted or linked back to as citations.
 */
export function sanitizeRichText(
  html: string,
  options: { mirror?: boolean } = {},
): string {
  markMirrors = Boolean(options.mirror);
  try {
    return DOMPurify.sanitize(protectComparisons(html), {
      ALLOWED_TAGS,
      ALLOWED_ATTR,
    });
  } finally {
    markMirrors = false;
  }
}

export { mightContainMath } from "./mathDetect";

const linkify = new LinkifyIt();

/**
 * Text nodes enhancement may touch. Only URL detection skips existing links. Anything inside code
 * or preformatted text, typeset math output, or an inline `<met math>` is
 * authored/rendered content that must never be rewritten - which is also
 * what makes enhancement idempotent: a second pass finds neither bare URLs
 * (already anchors) nor math delimiters (already rendered).
 */
const SKIPPED_ANCESTORS = `${NO_MATH_SELECTOR}, met-cite, met-xref, wiki-cite, wiki-xref`;

function eligibleTextNodes(root: Node, skip = SKIPPED_ANCESTORS): Text[] {
  const rootElement = root instanceof Element ? root : root.parentElement;
  if (rootElement?.closest(skip)) return [];
  // Elements are visited too so a skipped one (rendered math, code, a
  // link) is rejected with its whole subtree in one step, instead of
  // testing `closest()` for every text node inside it.
  const walker = document.createTreeWalker(
    root,
    NodeFilter.SHOW_ELEMENT | NodeFilter.SHOW_TEXT,
    {
      acceptNode(node) {
        if (node.nodeType === Node.TEXT_NODE) return NodeFilter.FILTER_ACCEPT;
        return (node as Element).matches(skip)
          ? NodeFilter.FILTER_REJECT
          : NodeFilter.FILTER_SKIP;
      },
    },
  );
  const nodes: Text[] = [];
  for (let n = walker.nextNode(); n; n = walker.nextNode()) {
    nodes.push(n as Text);
  }
  return nodes;
}

/**
 * Wraps bare URLs (https://..., www....) in real <a> tags - covers "I just
 * pasted a URL and want it clickable" without requiring the author to
 * hand-write <a href>. Never touches text inside an existing link (so
 * explicit links are never double-wrapped), code, or math output.
 */
function autoLinkifyUrls(textNodes: readonly Text[]): void {
  for (const textNode of textNodes) {
    const text = textNode.textContent ?? "";
    const links = linkify.match(text);
    if (!links) continue;
    const math = findDelimitedMath(text);
    const matches = links.filter(
      (link) =>
        !math.some((m) => m.start < link.lastIndex && m.end > link.index),
    );
    if (!matches || matches.length === 0) continue;

    const fragment = document.createDocumentFragment();
    let cursor = 0;
    for (const match of matches) {
      if (match.index > cursor) {
        fragment.appendChild(
          document.createTextNode(text.slice(cursor, match.index)),
        );
      }
      const a = document.createElement("a");
      a.href = match.url;
      a.textContent = match.text;
      a.target = "_blank";
      a.rel = "noopener noreferrer";
      fragment.appendChild(a);
      cursor = match.lastIndex;
    }
    if (cursor < text.length) {
      fragment.appendChild(document.createTextNode(text.slice(cursor)));
    }
    textNode.replaceWith(fragment);
  }
}

/**
 * A per-element generation counter. Every content replacement bumps it,
 * and an engine that finishes loading only typesets if its generation is
 * still current - so a slow engine never typesets (or tags with an old
 * source) content that has since been replaced, including by text with no
 * math at all. Detached elements are still typeset while current: their
 * content is what the page will show if they are reinserted, and no caller
 * re-runs typesetting on reconnect.
 */
const typesetGeneration = new WeakMap<HTMLElement, number>();
function nextGeneration(el: HTMLElement): number {
  const generation = (typesetGeneration.get(el) ?? 0) + 1;
  typesetGeneration.set(el, generation);
  return generation;
}
function isCurrent(el: HTMLElement, generation: number): boolean {
  return typesetGeneration.get(el) === generation;
}

/** MathJax groups adjacent text, including wbr and br, within a single
 * parent. Never join sibling blocks, title and caption, or skipped subtrees.
 * Keep live ranges so only the matched source is replaced after conversion. */
function mathRanges(el: HTMLElement) {
  const ranges = [];
  for (const first of eligibleTextNodes(el)) {
    if (!first.nextSibling && !/[$\\]/.test(first.data)) continue;
    let prev = first.previousSibling;
    while (
      prev instanceof Comment ||
      (prev instanceof Element && prev.matches("br,wbr"))
    )
      prev = prev.previousSibling;
    if (prev instanceof Text) continue;
    let value = "";
    const parts: { node: Text; offset: number }[] = [];
    for (let n: ChildNode | null = first; n; n = n.nextSibling) {
      if (n instanceof Text) {
        parts.push({ node: n, offset: value.length });
        value += n.data;
      } else if (n instanceof HTMLBRElement) value += " ";
      else if (
        !(
          n instanceof Comment ||
          (n instanceof Element && n.localName === "wbr")
        )
      )
        break;
    }
    for (const match of findDelimitedMath(value)) {
      const start = parts.find((p) => p.offset + p.node.length > match.start);
      const end = parts.find((p) => p.offset + p.node.length >= match.end);
      if (!start || !end) continue;
      const range = document.createRange();
      range.setStart(start.node, match.start - start.offset);
      range.setEnd(end.node, match.end - end.offset);
      ranges.push({
        range,
        eligible: () =>
          start.node.parentElement !== null &&
          start.node.parentElement === end.node.parentElement &&
          !start.node.parentElement.closest(SKIPPED_ANCESTORS),
        original: range.toString(),
        source: value.slice(match.start, match.end),
      });
    }
  }
  return ranges;
}

/** Cheap mutation precheck. Only the full scan allocates live ranges. */
export function hasMathDelimiter(el: HTMLElement): boolean {
  return eligibleTextNodes(el).some((node) => /[$\\]/.test(node.data));
}

/** Link preparation is safe for inactive slides. It never imports MathJax. */
export function prepareRichDom(el: HTMLElement): void {
  autoLinkifyUrls(eligibleTextNodes(el, `${SKIPPED_ANCESTORS}, a`));
}

/** Process replaced caption content, invalidating even a pending math-to-plain update. */
export function postProcess(el: HTMLElement, _html: string): void {
  nextGeneration(el);
  enhanceRichDom(el);
}

/** Render only eligible matches. The queue checks both generation and owner
 * before committing. A scan of already rendered content is a no-op. */
export async function typesetMath(
  el: HTMLElement,
  current: () => boolean = () => true,
  committed?: () => void,
): Promise<boolean> {
  const ranges = mathRanges(el);
  if (!ranges.length) return true;
  const generation = nextGeneration(el);
  const valid = () => isCurrent(el, generation) && current();
  try {
    const { renderMathInScope } = await import("./mathjax/engine");
    if (!valid()) return false;
    const css = await renderMathInScope(el, valid, ranges, committed);
    if (css === null || !valid()) return false;
    adoptIntoShadowRoot(el, updateSheet("mathjax", css));
    return true;
  } catch (err) {
    console.warn(
      `MathJax: ${err instanceof Error ? err.message : String(err)}`,
    );
    return false;
  }
}

export function enhanceRichDom(root: HTMLElement): void {
  prepareRichDom(root);
  void typesetMath(root);
}
