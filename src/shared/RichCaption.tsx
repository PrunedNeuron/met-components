import DOMPurify from "dompurify";
import renderMathInElement from "katex/contrib/auto-render";
import { LinkifyIt } from "linkify-it";
import type { ElementType } from "react";
import { memo, useEffect, useRef } from "react";

/**
 * Captions/titles are hand-typed by wiki authors with edit rights - the
 * same trust level this whole project has used throughout (identical to
 * htmlok's raw HTML passthrough, or syntax.php's attribute passthrough).
 * Real HTML in captions is therefore consistent with the project's
 * existing threat model, not a new risk being introduced.
 *
 * DOMPurify is still used as defense-in-depth: it protects against
 * *accidental* issues (stray unescaped "<" from pasted text, a copied
 * snippet that happens to include something unintended) rather than a
 * hostile-author scenario the rest of the system doesn't defend against
 * either. The allowlist below covers exactly the stated use cases - links,
 * basic inline formatting, and inline icons (raster or vector) - and
 * nothing that can execute script or navigate via non-http(s) schemes.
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

function postProcess(el: HTMLElement) {
  autoLinkifyUrls(el);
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
}

export type RichCaptionProps = {
  html: string;
  as?: ElementType;
  className?: string;
};

/**
 * Renders sanitized rich-caption HTML (links, icons, formatting, math -
 * see sanitizeRichText/buildCaptionHtml above), then post-processes it
 * for auto-linked bare URLs and KaTeX math.
 *
 * This is wrapped in React.memo deliberately, not just for a minor perf
 * win: dangerouslySetInnerHTML content that's then mutated further by an
 * effect (adding <a> tags, KaTeX markup) is fragile against ANY re-render
 * of an ancestor component, because React's reconciliation resets the
 * DOM to match the __html value again on the next render pass regardless
 * of whether that value itself changed. Concretely: Figure's own
 * imgStatus state (loading -> loaded) was re-rendering the whole
 * component almost immediately after mount, silently wiping out the
 * auto-linked URLs a few milliseconds after this component's effect had
 * successfully added them - confirmed by tracing it in a real browser,
 * not assumed. React.memo's shallow prop comparison (html and className
 * are both plain strings) means this subtree only re-renders when its
 * OWN props actually change, insulating it from unrelated parent state.
 */
export const RichCaption = memo(function RichCaption({
  html,
  as,
  className,
}: RichCaptionProps) {
  const Tag = (as ?? "span") as ElementType;
  const ref = useRef<HTMLElement>(null);

  // biome-ignore lint/correctness/useExhaustiveDependencies: html is an intentional trigger dependency - the effect reads the DOM via ref.current (which reflects the new html after render), not the html string directly, but must still re-run whenever html changes
  useEffect(() => {
    if (!ref.current) return;
    postProcess(ref.current);
  }, [html]);

  return (
    <Tag
      className={className}
      // biome-ignore lint/suspicious/noExplicitAny: ref type intentionally varies with the dynamic `as` tag
      ref={ref as any}
      // biome-ignore lint/security/noDangerouslySetInnerHtml: sanitized by the caller via sanitizeRichText before this component ever receives it
      dangerouslySetInnerHTML={{ __html: html }}
    />
  );
});
