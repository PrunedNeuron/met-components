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

export type CaptionStyle =
  | "default"
  | "minimal"
  | "badge"
  | "quote"
  | "eyebrow"
  | "underline"
  | "serif"
  | "boxed";

/**
 * Combines title + caption into ONE html string using the established
 * inline "<strong>Title</strong>: caption text" pattern - both may
 * contain rich HTML (links, icons, formatting), not just plain text.
 *
 * The "badge" and "eyebrow" caption styles render the title visually
 * separated from the caption already (a filled pill, or its own line
 * above via display:block) - a literal ": " after it would read as
 * redundant punctuation, so those two use a plain space instead.
 */
export function buildCaptionHtml(
  title?: string,
  caption?: string,
  style: CaptionStyle = "default",
): string {
  if (!title && !caption) return "";
  const separator = style === "badge" || style === "eyebrow" ? " " : ": ";
  if (title && caption)
    return `<strong>${title}</strong>${separator}${caption}`;
  return title ? `<strong>${title}</strong>` : (caption ?? "");
}

const linkify = new LinkifyIt();

/**
 * Walks the rendered caption's text nodes and wraps bare URLs
 * (https://..., www....) in real <a> tags - covers "I just pasted a URL
 * and want it clickable" without requiring the author to hand-write
 * <a href>. Skips any text already inside an existing <a> (so explicit
 * links authors wrote themselves are never double-wrapped or disturbed).
 */
function autoLinkifyUrls(root: HTMLElement): void {
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT, {
    acceptNode(node) {
      let el = node.parentElement;
      while (el && el !== root) {
        if (el.tagName === "A") return NodeFilter.FILTER_REJECT;
        el = el.parentElement;
      }
      return NodeFilter.FILTER_ACCEPT;
    },
  });

  const textNodes: Text[] = [];
  let current: Node | null = walker.nextNode();
  while (current) {
    textNodes.push(current as Text);
    current = walker.nextNode();
  }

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

function postProcessWithKatex(el: HTMLElement, html: string): void {
  // Loaded dynamically, together - a static import would ship KaTeX's
  // ~1.4MB CSS (embedded font data) even when a caption never needs it.
  Promise.all([import("katex/contrib/auto-render"), loadKatexCss()]).then(
    ([{ default: renderMathInElement }, css]) => {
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
    },
  );
}

function postProcessWithMathJax(el: HTMLElement, html: string): void {
  // Dynamic import so MathJax's core and the configured font (see
  // mathjax/fonts.ts) never ship in a build configured for KaTeX.
  import("./mathjax/engine")
    .then(({ renderMathInScope }) => renderMathInScope(el))
    .then((css) => {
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
 * Exported for Carousel's own imperative slide DOM builder
 * (`components/carousel/CarouselSlideView.ts`), which sets sanitized
 * caption/title HTML directly via the DOM API rather than through this
 * module's own `RichCaption` React component (Swiper Core needs to own
 * `.swiper-wrapper`'s subtree directly - see that file's own header
 * comment) - reusing this one pipeline (auto-linkify + math) instead of a
 * second, independent copy of it.
 */
export function postProcess(el: HTMLElement, html: string): void {
  autoLinkifyUrls(el);
  typesetMath(el, html);
}

/**
 * Math-only half of `postProcess` (no URL auto-linking): typesets
 * `$..$`/`$$..$$`/`\(..\)`/`\[..\]` inside `el` in place with whichever
 * engine this build is configured for. For authored content that must not
 * be rewritten beyond math (e.g. `<met-table>` cells).
 */
export function typesetMath(el: HTMLElement, html: string): void {
  if (!mightContainMath(html)) return;
  if (MATH_FONT) {
    postProcessWithMathJax(el, html);
  } else {
    postProcessWithKatex(el, html);
  }
}

export type RichCaptionProps = {
  html: string;
  as?: ElementType;
  className?: string;
  part?: string;
};

/**
 * Renders sanitized rich-caption HTML (links, icons, formatting, math),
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
export const RichCaption = memo(function RichCaption({
  html,
  as,
  className,
  part,
}: RichCaptionProps) {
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
