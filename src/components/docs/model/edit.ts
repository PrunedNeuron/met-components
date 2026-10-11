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
  DocNode,
  Inline,
  RawSegment,
} from "./docNode";

export type PathStep =
  /** Index into the document's or a flow body's blocks. */
  | { kind: "block"; index: number }
  /** Index into a components body's children. */
  | { kind: "child"; index: number }
  /** Index into a paragraph's or phrasing body's inlines. */
  | { kind: "inline"; index: number };

export type NodePath = PathStep[];

export const pathKey = (path: NodePath): string =>
  path.map((s) => `${s.kind[0]}${s.index}`).join(".");

/** The DocNode a path points at, if it points at one. */
export function nodeAt(doc: DocDocument, path: NodePath): DocNode | undefined {
  let blocks: Block[] | undefined = doc.blocks;
  let children: (DocNode | RawSegment)[] | undefined;
  let inlines: Inline[] | undefined;
  let current: DocNode | undefined;
  for (const step of path) {
    let next: DocNode | undefined;
    if (step.kind === "block") {
      const block: Block | undefined = blocks?.[step.index];
      if (block?.type === "component") next = block.node;
      else if (block?.type === "paragraph") {
        inlines = block.inlines;
        blocks = undefined;
        children = undefined;
        current = undefined;
        continue;
      } else return undefined;
    } else if (step.kind === "child") {
      const child = children?.[step.index];
      if (child?.type !== "node") return undefined;
      next = child;
    } else {
      const inline = inlines?.[step.index];
      if (inline?.type !== "component") return undefined;
      next = inline.node;
    }
    current = next;
    blocks = next.body?.type === "flow" ? next.body.blocks : undefined;
    children =
      next.body?.type === "components" ? next.body.children : undefined;
    inlines = next.body?.type === "phrasing" ? next.body.inlines : undefined;
  }
  return current;
}

type NodeUpdater = (node: DocNode) => DocNode;

function updateInlines(
  inlines: Inline[],
  path: NodePath,
  fn: NodeUpdater,
): Inline[] {
  const [step, ...rest] = path;
  if (step?.kind !== "inline") return inlines;
  return inlines.map((inline, i) =>
    i === step.index && inline.type === "component"
      ? { ...inline, node: updateNode(inline.node, rest, fn) }
      : inline,
  );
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

/** Every DocNode with its path, depth-first in source order. */
export function listNodes(
  doc: DocDocument,
): { path: NodePath; node: DocNode }[] {
  const out: { path: NodePath; node: DocNode }[] = [];
  const visitInlines = (inlines: Inline[], base: NodePath) => {
    inlines.forEach((inline, i) => {
      if (inline.type === "component")
        visitNode(inline.node, [...base, { kind: "inline", index: i }]);
    });
  };
  const visitBlocks = (blocks: Block[], base: NodePath) => {
    blocks.forEach((block, i) => {
      const path: NodePath = [...base, { kind: "block", index: i }];
      if (block.type === "component") visitNode(block.node, path);
      else if (block.type === "paragraph") visitInlines(block.inlines, path);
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
