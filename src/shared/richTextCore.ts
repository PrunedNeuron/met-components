// The DOM half of the rich-text pipeline - sanitizing, URL auto-linking,
// math typesetting - with no React dependency, so light-DOM components
// (`<met-table>`) can load it on demand without pulling in React. The
// React `RichText` component lives in RichText.tsx and re-exports this.
import DOMPurify from "dompurify";
import { LinkifyIt } from "linkify-it";
import {
  ensureCopyMathAsTexListener,
  tagRenderedMathWithSources,
} from "./copyableMath";
import { loadKatexCss } from "./katexStyles";
import { MATH_FONT } from "./mathConfig";
import { mightContainMath } from "./mathDetect";
import { adoptIntoShadowRoot, getSheet, updateSheet } from "./stylesheets";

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

/** Set while sanitizing a mirror (a lightbox's copy of a caption). */
let markMirrors = false;
DOMPurify.addHook("afterSanitizeElements", (node) => {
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
    return DOMPurify.sanitize(html, { ALLOWED_TAGS, ALLOWED_ATTR });
  } finally {
    markMirrors = false;
  }
}

/**
 * Cheap heuristic for "does this text contain LaTeX delimiters", used to
 * decide whether the lazily-loaded math engine needs loading at all.
 * Lives here (re-exported by useCaptionHtml.ts) since postProcess below
 * needs it directly and importing the other way would be circular.
 */
export { mightContainMath } from "./mathDetect";

const linkify = new LinkifyIt();

/**
 * Text nodes enhancement may touch. Anything inside an existing link, code
 * or preformatted text, typeset math output, or an inline `<met math>` is
 * authored/rendered content that must never be rewritten - which is also
 * what makes enhancement idempotent: a second pass finds neither bare URLs
 * (already anchors) nor math delimiters (already rendered).
 */
const SKIPPED_ANCESTORS =
  "a, code, pre, script, style, mjx-container, .katex, met-math";

function eligibleTextNodes(root: Node): Text[] {
  const rootElement = root instanceof Element ? root : root.parentElement;
  if (rootElement?.closest(SKIPPED_ANCESTORS)) return [];
  // Elements are visited too so a skipped one (rendered math, code, a
  // link) is rejected with its whole subtree in one step, instead of
  // testing `closest()` for every text node inside it.
  const walker = document.createTreeWalker(
    root,
    NodeFilter.SHOW_ELEMENT | NodeFilter.SHOW_TEXT,
    {
      acceptNode(node) {
        if (node.nodeType === Node.TEXT_NODE) return NodeFilter.FILTER_ACCEPT;
        return (node as Element).matches(SKIPPED_ANCESTORS)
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
    const matches = linkify.match(text);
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

/**
 * One shared import per engine. A rejected load is forgotten so the next
 * caption retries it instead of reusing the failure.
 */
let katexRenderer: Promise<typeof import("katex/contrib/auto-render")> | null =
  null;
let mathJaxEngine: Promise<typeof import("./mathjax/engine")> | null = null;
function loadKatexRenderer() {
  katexRenderer ??= import("katex/contrib/auto-render").catch((err) => {
    katexRenderer = null;
    throw err;
  });
  return katexRenderer;
}
function loadMathJaxEngine() {
  mathJaxEngine ??= import("./mathjax/engine").catch((err) => {
    mathJaxEngine = null;
    throw err;
  });
  return mathJaxEngine;
}

function postProcessWithKatex(
  el: HTMLElement,
  html: string,
  generation: number,
): void {
  // Loaded dynamically, together - a static import would ship KaTeX's
  // ~1.4MB CSS (embedded font data) even when a caption never needs it.
  Promise.all([loadKatexRenderer(), loadKatexCss()])
    .then(([{ default: renderMathInElement }, css]) => {
      if (!isCurrent(el, generation)) return;
      // Adopted before rendering: unstyled KaTeX markup renders as
      // overlapping, garbled sub/superscripts with no usable fallback, so
      // the stylesheet must be in place before the math HTML paints.
      adoptIntoShadowRoot(el, getSheet("katex", css));
      renderMathInElement(el, {
        delimiters: [
          { left: "$$", right: "$$", display: true },
          { left: "\\[", right: "\\]", display: true },
          { left: "$", right: "$", display: false },
          { left: "\\(", right: "\\)", display: false },
        ],
        throwOnError: false,
        errorCallback: (message) => console.warn(`KaTeX: ${message}`),
      });
      // Lets a copied caption paste back as real LaTeX - see copyableMath.ts.
      tagRenderedMathWithSources(el, html, ".katex");
    })
    .catch((err) => {
      console.warn(
        `KaTeX: ${err instanceof Error ? err.message : String(err)}`,
      );
    });
}

function postProcessWithMathJax(
  el: HTMLElement,
  html: string,
  generation: number,
): void {
  // Dynamic import so MathJax's core and the configured font (see
  // mathjax/fonts.ts) never ship in a build configured for KaTeX.
  loadMathJaxEngine()
    .then(({ renderMathInScope }) =>
      isCurrent(el, generation)
        ? renderMathInScope(el, () => isCurrent(el, generation))
        : null,
    )
    .then((css) => {
      if (css === null || !isCurrent(el, generation)) return;
      tagRenderedMathWithSources(el, html, "mjx-container");
      // MathJax's CSS is adaptive (grows as more math is typeset) -
      // updateSheet keeps every shadow root that adopted it in sync on
      // every call, not just the first.
      adoptIntoShadowRoot(el, updateSheet("mathjax", css));
    })
    .catch((err) => {
      console.warn(
        `MathJax: ${err instanceof Error ? err.message : String(err)}`,
      );
    });
}

/**
 * Post-processes a rendered string-HTML surface (a sanitized caption) whose
 * content was just replaced with `html`: auto-links bare URLs, then
 * typesets math. Any typesetting still pending for the previous content is
 * cancelled, even when `html` has no math. Exported for surfaces that set
 * sanitized HTML directly rather than through the `RichText` component
 * (`<met-table>`'s caption, see Table.element.ts).
 */
export function postProcess(el: HTMLElement, html: string): void {
  autoLinkifyUrls(eligibleTextNodes(el));
  const generation = nextGeneration(el);
  if (mightContainMath(html)) startTypeset(el, html, generation);
}

/**
 * Math-only half of `postProcess` for content that was NOT replaced:
 * typesets `$..$`/`$$..$$`/`\(..\)`/`\[..\]` inside `el` in place with
 * whichever engine this build is configured for. Only a call that will
 * typeset starts a new generation: a re-scan finding no raw math left (the
 * usual pass right after typesetting) must not make the in-flight call skip
 * tagging what it just rendered.
 */
export function typesetMath(el: HTMLElement, html: string): void {
  if (!mightContainMath(html)) return;
  startTypeset(el, html, nextGeneration(el));
}

function startTypeset(el: HTMLElement, html: string, generation: number): void {
  if (MATH_FONT) {
    postProcessWithMathJax(el, html, generation);
  } else {
    postProcessWithKatex(el, html, generation);
  }
}

/**
 * Enhances ALREADY-PARSED, trusted DOM in place - the counterpart of
 * `sanitizeRichText` for server-rendered content (DokuWiki's own table
 * cells and headers). Nothing is sanitized, serialized or rebuilt: native
 * elements, attributes and event targets stay exactly as they are; only
 * bare URLs in plain text become links and `$..$` math is typeset.
 *
 * Idempotent and cheap to repeat: text inside links, code, rendered math
 * and `<met math>` is never visited, so a second pass neither duplicates
 * anchors nor re-typesets rendered math, and plain-text content never loads
 * a math engine (only text that still contains raw delimiters does).
 */
export function enhanceRichDom(root: HTMLElement): void {
  const textNodes = eligibleTextNodes(root);
  autoLinkifyUrls(textNodes);
  // Re-read after linking (nodes were replaced); the joined text is the raw
  // author-order source copy-as-LaTeX tagging pairs rendered math against.
  const raw = eligibleTextNodes(root)
    .map((n) => n.data)
    .join("\n");
  typesetMath(root, raw);
}
