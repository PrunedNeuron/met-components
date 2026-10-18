import DOMPurify from "dompurify";
import { LinkifyIt } from "linkify-it";
import type { ElementType } from "react";
import { memo, useEffect, useRef } from "react";
import {
  ensureCopyMathAsTexListener,
  tagRenderedMathWithSources,
} from "./copyableMath";
import { loadKatexCss } from "./katexStyles";
import { MATH_FONT } from "./mathConfig";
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
];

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

export function sanitizeRichText(html: string): string {
  return DOMPurify.sanitize(html, { ALLOWED_TAGS, ALLOWED_ATTR });
}

/**
 * Cheap heuristic for "does this text contain LaTeX delimiters", used to
 * decide whether the lazily-loaded math engine needs loading at all.
 * Lives here (re-exported by useCaptionHtml.ts) since postProcess below
 * needs it directly and importing the other way would be circular.
 */
export function mightContainMath(text: string): boolean {
  return /\$|\\\(|\\\[/.test(text);
}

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
 * The source each element was last asked to typeset. The engines load
 * asynchronously; if the element's content was replaced (or it left the
 * page) meanwhile, the stale callback must not typeset or tag it with the
 * old source - the newer call handles the current content.
 */
const latestTypeset = new WeakMap<HTMLElement, string>();
function isLatestTypeset(el: HTMLElement, html: string): boolean {
  return el.isConnected && latestTypeset.get(el) === html;
}

function postProcessWithKatex(el: HTMLElement, html: string): void {
  // Loaded dynamically, together - a static import would ship KaTeX's
  // ~1.4MB CSS (embedded font data) even when a caption never needs it.
  Promise.all([import("katex/contrib/auto-render"), loadKatexCss()])
    .then(([{ default: renderMathInElement }, css]) => {
      if (!isLatestTypeset(el, html)) return;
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

function postProcessWithMathJax(el: HTMLElement, html: string): void {
  // Dynamic import so MathJax's core and the configured font (see
  // mathjax/fonts.ts) never ship in a build configured for KaTeX.
  import("./mathjax/engine")
    .then(({ renderMathInScope }) =>
      isLatestTypeset(el, html) ? renderMathInScope(el) : null,
    )
    .then((css) => {
      if (css === null || !isLatestTypeset(el, html)) return;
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
 * Post-processes a rendered string-HTML surface (a sanitized caption):
 * auto-links bare URLs, then typesets math. Exported for surfaces that set
 * sanitized HTML directly rather than through the `RichText` component
 * (`<met-table>`'s caption, see Table.element.ts).
 */
export function postProcess(el: HTMLElement, html: string): void {
  autoLinkifyUrls(eligibleTextNodes(el));
  typesetMath(el, html);
}

/**
 * Math-only half of `postProcess`: typesets `$..$`/`$$..$$`/`\(..\)`/
 * `\[..\]` inside `el` in place with whichever engine this build is
 * configured for.
 */
export function typesetMath(el: HTMLElement, html: string): void {
  // Only a call that will typeset claims the element: a re-scan finding no
  // raw math left (the usual pass right after typesetting) must not make
  // the in-flight call skip tagging what it just rendered.
  if (!mightContainMath(html)) return;
  latestTypeset.set(el, html);
  if (MATH_FONT) {
    postProcessWithMathJax(el, html);
  } else {
    postProcessWithKatex(el, html);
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

export type RichTextProps = {
  html: string;
  as?: ElementType;
  className?: string;
  part?: string;
};

/**
 * Renders sanitized rich HTML (links, icons, formatting, math),
 * then post-processes it for auto-linked bare URLs and math rendering.
 *
 * Wrapped in `React.memo` deliberately: `dangerouslySetInnerHTML` content
 * that an effect then mutates further (adding `<a>` tags, math markup) is
 * reset by React on any ancestor re-render, regardless of whether `html`
 * itself changed - e.g. Figure's `imgStatus` transition re-rendering the
 * tree would otherwise wipe out already-added auto-linked URLs a moment
 * after they appeared. Memoizing on the (plain-string) props means this
 * subtree only re-renders when its own props actually change.
 */
export const RichText = memo(function RichText({
  html,
  as,
  className,
  part,
}: RichTextProps) {
  const Tag = (as ?? "span") as ElementType;
  const ref = useRef<HTMLElement>(null);

  useEffect(() => {
    if (!ref.current) return;
    postProcess(ref.current, html);
  }, [html]);

  return (
    <Tag
      className={className}
      part={part}
      // biome-ignore lint/suspicious/noExplicitAny: ref type intentionally varies with the dynamic `as` tag
      ref={ref as any}
      // biome-ignore lint/security/noDangerouslySetInnerHtml: sanitized by the caller via sanitizeRichText before this component ever receives it
      dangerouslySetInnerHTML={{ __html: html }}
    />
  );
});
