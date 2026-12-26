import { NAME_ATTRIBUTES, shortenLabel } from "../../xref/labels";
import { type HElement, type HNode, txt } from "./hast";

const attr = (node: HElement, name: string): string | undefined =>
  node.attrs.find(([key]) => key === name)?.[1] ?? undefined;

const textOf = (nodes: readonly HNode[]): string =>
  nodes
    .map((node) =>
      node.type === "element"
        ? textOf(node.children)
        : node.type === "text"
          ? node.value
          : "",
    )
    .join("");

/**
 * Cross-references over the compiled page - inc/component.php nameXrefs():
 * one without its own `text` is labelled with its target's name before any
 * script runs. A target the page does not name keeps its id.
 */
export function nameXrefs(
  nodes: HNode[],
  plainText: (html: string) => string,
): void {
  const names = new Map<string, string>();
  const xrefs: HElement[] = [];
  const visit = (siblings: readonly HNode[]) => {
    for (const node of siblings) {
      if (node.type !== "element") continue;
      if (node.tag === "met-xref") xrefs.push(node);
      const id = attr(node, "id")?.trim();
      const name = id ? nameOf(node, plainText) : "";
      if (id && name && !names.has(id)) names.set(id, name);
      visit(node.children);
    }
  };
  visit(nodes);
  for (const node of xrefs) {
    const [link] = node.children;
    const name = names.get(attr(node, "target")?.trim() ?? "");
    // Caption bodies carry no fallback of their own (compileInlineCaptionBody()).
    if (!name || link?.type !== "element" || attr(node, "text")?.trim())
      continue;
    link.children = [
      txt(attr(node, "format") === "short" ? shortenLabel(name) : name),
    ];
  }
}

function nameOf(node: HElement, plainText: (html: string) => string): string {
  if (/^h[1-6]$/.test(node.tag)) return textOf(node.children).trim();
  const attribute =
    node.tag === "met-figure" ? "title" : NAME_ATTRIBUTES[node.tag];
  const name = plainText((attribute && attr(node, attribute)) ?? "");
  return node.tag === "met-figure" ? name : name.replace(/\s*[.:]$/, "");
}
