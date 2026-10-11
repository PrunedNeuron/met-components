/**
 * Mounts the compiled HTML AST as real DOM - the live preview of every
 * builder, example and story. The content is user-editable, so it is
 * treated as untrusted: elements, attributes and text are created only
 * through `createElement` / `setAttribute` / `createTextNode`, never via
 * `innerHTML` or any HTML parsing, and the AST has already been through
 * `compile.ts`, which applies the plugin's own attribute, URL and caption
 * policies. Rich caption attributes are sanitized by each component
 * itself (DOMPurify), exactly as on a real page.
 *
 * Updates are reconciled against what was mounted last time, so editing
 * an attribute or a text keeps live component state (carousel position,
 * active tab, open lightbox) - the same element instances are patched. A
 * custom element whose own children change shape is replaced as a whole:
 * several components rearrange their light DOM after upgrade
 * (`met-table` wraps its table, `met-card-grid` sorts its cards), so
 * patching inside them could fight the component.
 */

import { nameForTag } from "../model/contractIndex";
import type { HElement, HNode } from "../model/hast";
import { withParserImpliedElements } from "../model/hast";

type Mounted =
  | { kind: "text"; hnode: HNode & { type: "text" }; dom: Text }
  | { kind: "comment"; hnode: HNode & { type: "comment" }; dom: Comment }
  | { kind: "element"; hnode: HElement; dom: Element; children: Mounted[] };

function create(doc: Document, node: HNode): Mounted {
  if (node.type === "text") {
    return { kind: "text", hnode: node, dom: doc.createTextNode(node.value) };
  }
  if (node.type === "comment") {
    return { kind: "comment", hnode: node, dom: doc.createComment(node.value) };
  }
  const dom = doc.createElement(node.tag);
  for (const [name, value] of node.attrs) dom.setAttribute(name, value ?? "");
  const children = node.children.map((c) => create(doc, c));
  for (const child of children) dom.appendChild(child.dom);
  return { kind: "element", hnode: node, dom, children };
}

function sameShape(a: HNode, b: HNode): boolean {
  if (a.type !== b.type) return false;
  if (a.type === "element" && b.type === "element") return a.tag === b.tag;
  return true;
}

const isCustomElement = (tag: string) => tag.includes("-");

function patchAttributes(dom: Element, prev: HElement, next: HElement): void {
  const nextMap = new Map(next.attrs);
  for (const [name] of prev.attrs) {
    if (!nextMap.has(name)) dom.removeAttribute(name);
  }
  const prevMap = new Map(prev.attrs);
  for (const [name, value] of next.attrs) {
    if (prevMap.get(name) !== value || !dom.hasAttribute(name)) {
      dom.setAttribute(name, value ?? "");
    }
  }
}

/** Patches `mounted` to `next` in place where possible; returns the (possibly new) record. */
function reconcile(doc: Document, mounted: Mounted, next: HNode): Mounted {
  if (!sameShape(mounted.hnode, next)) {
    const fresh = create(doc, next);
    mounted.dom.replaceWith(fresh.dom);
    return fresh;
  }
  if (mounted.kind === "text" && next.type === "text") {
    if (mounted.dom.nodeValue !== next.value)
      mounted.dom.nodeValue = next.value;
    return { ...mounted, hnode: next };
  }
  if (mounted.kind === "comment" && next.type === "comment") {
    if (mounted.dom.nodeValue !== next.value)
      mounted.dom.nodeValue = next.value;
    return { ...mounted, hnode: next };
  }
  if (mounted.kind !== "element" || next.type !== "element") return mounted;
  const childrenFit =
    mounted.children.length === next.children.length &&
    mounted.children.every((c, i) =>
      sameShape(c.hnode, next.children[i] as HNode),
    );
  if (!childrenFit) {
    if (isCustomElement(next.tag)) {
      const fresh = create(doc, next);
      mounted.dom.replaceWith(fresh.dom);
      return fresh;
    }
    for (const child of mounted.children) child.dom.remove();
    const children = next.children.map((c) => create(doc, c));
    for (const child of children) mounted.dom.appendChild(child.dom);
    patchAttributes(mounted.dom, mounted.hnode, next);
    return { ...mounted, hnode: next, children };
  }
  patchAttributes(mounted.dom, mounted.hnode, next);
  const children = mounted.children.map((c, i) =>
    reconcile(doc, c, next.children[i] as HNode),
  );
  return { ...mounted, hnode: next, children };
}

export type MountHandle = { records: Mounted[] };

/**
 * Mounts `nodes` into `host` (or updates a previous mount). Returns the
 * handle to pass on the next call.
 */
export function mountHNodes(
  host: HTMLElement,
  input: HNode[],
  previous: MountHandle | null,
): MountHandle {
  const doc = host.ownerDocument;
  const nodes = withParserImpliedElements(input);
  if (
    previous &&
    previous.records.length === nodes.length &&
    previous.records.every((r, i) => sameShape(r.hnode, nodes[i] as HNode))
  ) {
    return {
      records: previous.records.map((r, i) =>
        reconcile(doc, r, nodes[i] as HNode),
      ),
    };
  }
  if (previous) for (const r of previous.records) r.dom.remove();
  host.replaceChildren();
  const records = nodes.map((n) => create(doc, n));
  for (const r of records) host.appendChild(r.dom);
  return { records };
}

/** Contract names of every met-component custom element in an AST. */
export function componentNamesIn(nodes: HNode[]): string[] {
  const names = new Set<string>();
  const visit = (list: HNode[]) => {
    for (const n of list) {
      if (n.type !== "element") continue;
      const name = nameForTag(n.tag);
      if (name) names.add(name);
      visit(n.children);
    }
  };
  visit(nodes);
  return [...names];
}
