/**
 * A minimal HTML AST - what `compile.ts` produces from the docs model, and
 * the single input of every browser-facing output: the HTML tab
 * (`printHtml`), the React tab (`printJsx.ts`), and the live preview
 * (`mountHNodes.ts`). Text and attribute values are stored DECODED; each
 * printer applies its own escaping.
 */

import { hsc } from "./attrs";

export type HElement = {
  type: "element";
  tag: string;
  /** Ordered attributes; `null` value = boolean attribute written bare. */
  attrs: [string, string | null][];
  children: HNode[];
};

export type HNode =
  | HElement
  | { type: "text"; value: string }
  | { type: "comment"; value: string };

export function el(
  tag: string,
  attrs: [string, string | null][] = [],
  children: HNode[] = [],
): HElement {
  return { type: "element", tag, attrs, children };
}

export function txt(value: string): HNode {
  return { type: "text", value };
}

const VOID = new Set(["br", "hr", "img", "col", "input", "meta", "link"]);

/**
 * HTML printer - escapes text and attribute values exactly like PHP's
 * `htmlspecialchars(ENT_QUOTES)` (the plugin's `buildSafeAttrString()` and
 * DokuWiki's `hsc()`), so the printed HTML is what DokuWiki serves.
 * Formatting is the compact, element-per-line shape real DokuWiki output
 * has, indented for readability where whitespace is insignificant.
 */
export function printHtml(nodes: HNode[]): string {
  const lines: string[] = [];
  const render = (node: HNode, indent: string, inline: boolean): string => {
    if (node.type === "text") return hsc(node.value);
    if (node.type === "comment") return `<!-- ${node.value} -->`;
    const attrs = node.attrs
      .map(([k, v]) => (v === null ? ` ${k}` : ` ${k}="${hsc(v)}"`))
      .join("");
    if (VOID.has(node.tag)) return `<${node.tag}${attrs}>`;
    if (inline || isPhrasingOnly(node)) {
      const inner = node.children.map((c) => render(c, "", true)).join("");
      return `<${node.tag}${attrs}>${inner}</${node.tag}>`;
    }
    const childIndent = `${indent}  `;
    const inner = node.children
      .filter((c) => !(c.type === "text" && c.value.trim() === ""))
      .map((c) => `${childIndent}${render(c, childIndent, false).trim()}`)
      .join("\n");
    return inner === ""
      ? `<${node.tag}${attrs}></${node.tag}>`
      : `<${node.tag}${attrs}>\n${inner}\n${indent}</${node.tag}>`;
  };
  for (const node of nodes) {
    if (node.type === "text" && node.value.trim() === "") continue;
    lines.push(render(node, "", false).trim());
  }
  return lines.join("\n");
}

const PHRASING_TAGS = new Set([
  "a",
  "abbr",
  "b",
  "br",
  "code",
  "del",
  "em",
  "i",
  "cite",
  "mark",
  "small",
  "span",
  "strong",
  "sub",
  "sup",
  "u",
  "img",
  "met-math",
  "met-cite",
  "met-xref",
  "wiki-math",
]);

/** Elements whose content is printed on one line (text-level content). */
function isPhrasingOnly(node: HElement): boolean {
  if (PHRASING_TAGS.has(node.tag)) return true;
  if (
    [
      "p",
      "h1",
      "h2",
      "h3",
      "h4",
      "h5",
      "h6",
      "td",
      "th",
      "li",
      "caption",
    ].includes(node.tag)
  ) {
    return true;
  }
  return node.children.every(
    (c) =>
      c.type === "text" ||
      c.type === "comment" ||
      (c.type === "element" && PHRASING_TAGS.has(c.tag)),
  );
}

export function isPhrasingTag(tag: string): boolean {
  return PHRASING_TAGS.has(tag);
}

/**
 * Canonical structural form used to compare this layer's HTML with real
 * PHP-rendered fixtures: element tags, attributes as sorted name/value
 * pairs, comments, and text. Whitespace is normalized only where HTML
 * rendering itself treats it as insignificant - runs collapse to one
 * space, and whitespace at the boundary of a non-phrasing (block)
 * element is dropped. The text content itself, and every element and
 * attribute, must match exactly.
 */
export type CanonicalNode =
  | { e: string; a: [string, string][]; c: CanonicalNode[] }
  | { t: string }
  | { m: string };

export function canonicalize(nodes: HNode[]): CanonicalNode[] {
  const visit = (list: HNode[], parentPhrasing: boolean): CanonicalNode[] => {
    const out: CanonicalNode[] = [];
    for (const node of list) {
      if (node.type === "comment") {
        out.push({ m: node.value.trim() });
      } else if (node.type === "text") {
        const value = node.value.replace(/\s+/g, " ");
        const last = out.at(-1);
        if (last && "t" in last) last.t += value;
        else out.push({ t: value });
      } else {
        const phrasing = PHRASING_TAGS.has(node.tag);
        out.push({
          e: node.tag,
          a: node.attrs
            .map(([k, v]): [string, string] => [k, v ?? ""])
            .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0)),
          c: visit(node.children, phrasing),
        });
      }
    }
    // Trim whitespace adjacent to block boundaries.
    const isBlock = (n: CanonicalNode | undefined) =>
      n !== undefined && "e" in n && !PHRASING_TAGS.has(n.e);
    const trimmed: CanonicalNode[] = [];
    out.forEach((n, i) => {
      if (!("t" in n)) {
        trimmed.push(n);
        return;
      }
      let t = n.t;
      const prev = out[i - 1];
      const next = out[i + 1];
      if (
        !parentPhrasing &&
        (i === 0 || isBlock(prev) || (prev && "m" in prev))
      )
        t = t.replace(/^ /, "");
      if (
        !parentPhrasing &&
        (i === out.length - 1 || isBlock(next) || (next && "m" in next))
      )
        t = t.replace(/ $/, "");
      if (t !== "") trimmed.push({ t });
    });
    // Phrasing parents: trim only their own outer edges when nested in a block.
    return trimmed;
  };
  return visit(nodes, false);
}

/**
 * Parses an HTML string (a PHP fixture) into the same AST, using the
 * browser's (or jsdom's) own HTML parser - so fixture comparisons are
 * DOM-structural, never textual.
 */
export function parseHtmlFragment(html: string, doc: Document): HNode[] {
  const template = doc.createElement("template");
  template.innerHTML = html;
  const convert = (n: Node): HNode | null => {
    if (n.nodeType === 3) return { type: "text", value: n.nodeValue ?? "" };
    if (n.nodeType === 8) return { type: "comment", value: n.nodeValue ?? "" };
    if (n.nodeType !== 1) return null;
    const e = n as Element;
    return {
      type: "element",
      tag: e.localName,
      attrs: Array.from(e.attributes).map((a) => [a.name, a.value]),
      children: Array.from(
        (e.localName === "template" ? (e as HTMLTemplateElement).content : e)
          .childNodes,
      )
        .map(convert)
        .filter((c): c is HNode => c !== null),
    };
  };
  return Array.from(template.content.childNodes)
    .map(convert)
    .filter((c): c is HNode => c !== null);
}

/**
 * Normalizes a parsed AST for comparison: block-element children trimmed
 * of insignificant whitespace (see `canonicalize`). Exposed for tests.
 */
export function canonicalHtml(nodes: HNode[]): string {
  return JSON.stringify(canonicalize(nodes));
}

/**
 * Inserts the elements the HTML parser implies but DokuWiki's markup
 * omits - `<tr>` directly inside `<table>` gets a `<tbody>` - so code that
 * creates DOM directly (React, the live preview) builds the same tree a
 * browser builds from the HTML.
 */
export function withParserImpliedElements(nodes: HNode[]): HNode[] {
  return nodes.map((node) => {
    if (node.type !== "element") return node;
    let children = withParserImpliedElements(node.children);
    if (node.tag === "table") {
      const grouped: HNode[] = [];
      let body: HElement | null = null;
      for (const child of children) {
        if (child.type === "element" && child.tag === "tr") {
          if (!body) {
            body = el("tbody");
            grouped.push(body);
          }
          body.children.push(child);
        } else if (child.type === "text" && child.value.trim() === "" && body) {
          body.children.push(child);
        } else {
          body = null;
          grouped.push(child);
        }
      }
      children = grouped;
    }
    return { ...node, children };
  });
}
