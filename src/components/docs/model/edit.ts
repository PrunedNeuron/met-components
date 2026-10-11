/**
 * Immutable editing operations on the shared model - what every builder
 * control dispatches. Nodes are addressed by a `NodePath`: the sequence of
 * steps from the document root through blocks, container children, flow
 * blocks and inline content.
 */

import type {
  Block,
  DocBody,
  DocDocument,
  DocList,
  DocNode,
  Inline,
  RawSegment,
} from "./docNode";

export type PathStep =
  /** Index into the document's or a flow body's blocks. */
  | { kind: "block"; index: number }
  /** Index into a components body's children. */
  | { kind: "child"; index: number }
  /** Index into inline content: a paragraph, phrasing body, list item, cell or format. */
  | { kind: "inline"; index: number }
  /** A list block's item. */
  | { kind: "item"; index: number }
  /** The nested list under a list item (index is always 0). */
  | { kind: "sublist"; index: number }
  /** A legacy table block's row, then that row's cell. */
  | { kind: "row"; index: number }
  | { kind: "cell"; index: number }
  /** Into the children of a `**bold**`-style format inline. */
  | { kind: "format"; index: number };

export type NodePath = PathStep[];

export const pathKey = (path: NodePath): string =>
  path.map((s) => `${s.kind}${s.index}`).join(".");

/** The DocNode a path points at, if it points at one. */
export function nodeAt(doc: DocDocument, path: NodePath): DocNode | undefined {
  const key = pathKey(path);
  return listNodes(doc).find((n) => pathKey(n.path) === key)?.node;
}

type NodeUpdater = (node: DocNode) => DocNode;

/**
 * Inline content: `inline` steps reach a component, `format` steps reach
 * a format inline's children.
 */
function updateInlines(
  inlines: Inline[],
  path: NodePath,
  fn: NodeUpdater,
): Inline[] {
  const [step, ...rest] = path;
  if (step?.kind !== "inline" && step?.kind !== "format") return inlines;
  return inlines.map((inline, i) => {
    if (i !== step.index) return inline;
    if (step.kind === "inline" && inline.type === "component")
      return { ...inline, node: updateNode(inline.node, rest, fn) };
    if (step.kind === "format" && inline.type === "format")
      return { ...inline, children: updateInlines(inline.children, rest, fn) };
    return inline;
  });
}

function updateList(list: DocList, path: NodePath, fn: NodeUpdater): DocList {
  const [step, ...rest] = path;
  if (step?.kind !== "item") return list;
  return {
    ...list,
    items: list.items.map((item, i) => {
      if (i !== step.index) return item;
      if (rest[0]?.kind === "sublist" && item.children)
        return {
          ...item,
          children: updateList(item.children, rest.slice(1), fn),
        };
      return { ...item, inlines: updateInlines(item.inlines, rest, fn) };
    }),
  };
}

function updateBlocks(
  blocks: Block[],
  path: NodePath,
  fn: NodeUpdater,
): Block[] {
  const [step, ...rest] = path;
  if (step?.kind !== "block") return blocks;
  return blocks.map((block, i) => {
    if (i !== step.index) return block;
    if (block.type === "component")
      return { ...block, node: updateNode(block.node, rest, fn) };
    if (block.type === "paragraph")
      return { ...block, inlines: updateInlines(block.inlines, rest, fn) };
    if (block.type === "list")
      return { ...block, list: updateList(block.list, rest, fn) };
    if (block.type === "wikiTable") {
      const [row, cell, ...inner] = rest;
      if (row?.kind !== "row" || cell?.kind !== "cell") return block;
      return {
        ...block,
        rows: block.rows.map((r, ri) =>
          ri !== row.index
            ? r
            : {
                ...r,
                cells: r.cells.map((c, ci) =>
                  ci !== cell.index
                    ? c
                    : { ...c, inlines: updateInlines(c.inlines, inner, fn) },
                ),
              },
        ),
      };
    }
    return block;
  });
}

function updateNode(node: DocNode, path: NodePath, fn: NodeUpdater): DocNode {
  if (path.length === 0) return fn(node);
  const body = node.body;
  if (!body) return node;
  const [step, ...rest] = path;
  if (body.type === "components" && step?.kind === "child") {
    return {
      ...node,
      body: {
        ...body,
        children: body.children.map((child, i) =>
          i === step.index && child.type === "node"
            ? updateNode(child, rest, fn)
            : child,
        ),
      },
    };
  }
  if (body.type === "flow")
    return {
      ...node,
      body: { ...body, blocks: updateBlocks(body.blocks, path, fn) },
    };
  if (body.type === "phrasing")
    return {
      ...node,
      body: { ...body, inlines: updateInlines(body.inlines, path, fn) },
    };
  return node;
}

export function updateAt(
  doc: DocDocument,
  path: NodePath,
  fn: NodeUpdater,
): DocDocument {
  return { blocks: updateBlocks(doc.blocks, path, fn) };
}

/** Sets (or, with `undefined`, removes) one attribute - omission stays distinct from any value. */
export function setAttr(
  doc: DocDocument,
  path: NodePath,
  attribute: string,
  value: string | undefined,
): DocDocument {
  return updateAt(doc, path, (n) => {
    const attrs = { ...n.attrs };
    if (value === undefined) delete attrs[attribute];
    else attrs[attribute] = value;
    return { ...n, attrs };
  });
}

export function setBody(
  doc: DocDocument,
  path: NodePath,
  body: DocBody | undefined,
): DocDocument {
  return updateAt(doc, path, (n) => {
    const next = { ...n };
    if (body === undefined) delete next.body;
    else next.body = body;
    return next;
  });
}

function withChildren(
  doc: DocDocument,
  path: NodePath,
  fn: (children: (DocNode | RawSegment)[]) => (DocNode | RawSegment)[],
): DocDocument {
  return updateAt(doc, path, (n) =>
    n.body?.type === "components"
      ? { ...n, body: { ...n.body, children: fn(n.body.children) } }
      : n,
  );
}

export function insertChild(
  doc: DocDocument,
  path: NodePath,
  index: number,
  child: DocNode,
): DocDocument {
  return withChildren(doc, path, (children) => [
    ...children.slice(0, index),
    child,
    ...children.slice(index),
  ]);
}

export function removeChild(
  doc: DocDocument,
  path: NodePath,
  index: number,
): DocDocument {
  return withChildren(doc, path, (children) =>
    children.filter((_, i) => i !== index),
  );
}

export function moveChild(
  doc: DocDocument,
  path: NodePath,
  from: number,
  to: number,
): DocDocument {
  return withChildren(doc, path, (children) => {
    if (to < 0 || to >= children.length) return children;
    const next = children.slice();
    const [item] = next.splice(from, 1);
    if (item) next.splice(to, 0, item);
    return next;
  });
}

export function duplicateChild(
  doc: DocDocument,
  path: NodePath,
  index: number,
): DocDocument {
  return withChildren(doc, path, (children) => {
    const item = children[index];
    if (!item) return children;
    return [
      ...children.slice(0, index + 1),
      structuredClone(item),
      ...children.slice(index + 1),
    ];
  });
}

/**
 * Every DocNode with its path, depth-first in source order - every place
 * the parser can put a component (see walkNodes in docNode.ts): container
 * children, flow blocks, and inline content in paragraphs, phrasing
 * bodies, list items, legacy table cells and formatting.
 */
export function listNodes(
  doc: DocDocument,
): { path: NodePath; node: DocNode }[] {
  const out: { path: NodePath; node: DocNode }[] = [];
  const visitInlines = (inlines: Inline[], base: NodePath) => {
    inlines.forEach((inline, i) => {
      if (inline.type === "component")
        visitNode(inline.node, [...base, { kind: "inline", index: i }]);
      else if (inline.type === "format")
        visitInlines(inline.children, [...base, { kind: "format", index: i }]);
    });
  };
  const visitList = (list: DocList, base: NodePath) => {
    list.items.forEach((item, i) => {
      const path: NodePath = [...base, { kind: "item", index: i }];
      visitInlines(item.inlines, path);
      if (item.children)
        visitList(item.children, [...path, { kind: "sublist", index: 0 }]);
    });
  };
  const visitBlocks = (blocks: Block[], base: NodePath) => {
    blocks.forEach((block, i) => {
      const path: NodePath = [...base, { kind: "block", index: i }];
      if (block.type === "component") visitNode(block.node, path);
      else if (block.type === "paragraph") visitInlines(block.inlines, path);
      else if (block.type === "list") visitList(block.list, path);
      else if (block.type === "wikiTable")
        block.rows.forEach((row, ri) => {
          row.cells.forEach((cell, ci) => {
            visitInlines(cell.inlines, [
              ...path,
              { kind: "row", index: ri },
              { kind: "cell", index: ci },
            ]);
          });
        });
    });
  };
  const visitNode = (n: DocNode, path: NodePath) => {
    out.push({ path, node: n });
    const body = n.body;
    if (!body) return;
    if (body.type === "components") {
      body.children.forEach((child, i) => {
        if (child.type === "node")
          visitNode(child, [...path, { kind: "child", index: i }]);
      });
    } else if (body.type === "flow") visitBlocks(body.blocks, path);
    else if (body.type === "phrasing") visitInlines(body.inlines, path);
  };
  visitBlocks(doc.blocks, []);
  return out;
}

/** Path of the first node named `name` (the builder's initial focus). */
export function firstPathOf(
  doc: DocDocument,
  name: string,
): NodePath | undefined {
  return listNodes(doc).find((n) => n.node.name === name)?.path;
}
