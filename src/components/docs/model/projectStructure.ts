import { figureContract } from "../../../contracts/figure.contract";
import {
  type ProjectPreset,
  projectPreset,
} from "../../../contracts/project.contract";
import type { Block, DocDocument, DocNode, RawSegment } from "./docNode";

/**
 * What `<met project preset>` and `figure-defaults` add to a page -
 * inc/project.php, over the docs model. The result is the page with every
 * section and attribute written out; the compiler then treats it like any
 * other.
 */
export function applyProjectPresets<T extends DocDocument | DocNode>(
  doc: T,
): T {
  return ("blocks" in doc
    ? { ...doc, blocks: blocks(doc.blocks, undefined) }
    : component(doc, undefined)) as unknown as T;
}

type FigureDefault = { prop: string; value: unknown; text: string };

type Project = {
  preset: ProjectPreset | undefined;
  /** By attribute name. */
  figures: ReadonlyMap<string, FigureDefault>;
};

const SECTIONS = new Set([
  "project-section",
  "project-body",
  "project-references",
]);

const HEADING_TAG = /^h[1-6]$/;

function blocks(list: readonly Block[], project: Project | undefined): Block[] {
  return list.map((block) =>
    block.type === "component"
      ? { ...block, node: component(block.node, project) }
      : block,
  );
}

function component(
  node: DocNode,
  outer: Project | undefined,
  parent?: string,
): DocNode {
  const project = node.name === "project" ? readProject(node) : outer;
  const attrs =
    node.name === "project" || !outer
      ? node.attrs
      : withDefaults(node, outer, parent);
  let body = node.body;
  if (body?.type === "components")
    body = {
      type: "components",
      children: body.children.map((child) =>
        child.type === "node" ? component(child, project, node.name) : child,
      ),
    };
  else if (body?.type === "flow")
    body = { type: "flow", blocks: blocks(body.blocks, project) };
  const next: DocNode = { ...node, attrs, ...(body ? { body } : {}) };
  return node.name === "project" && project?.preset?.sections
    ? structured(next, project.preset.sections)
    : next;
}

function readProject(node: DocNode): Project {
  const preset = projectPreset(node.attrs.preset);
  return {
    preset,
    figures: new Map([
      ...figureDefaults(JSON.stringify(preset?.figures ?? {})),
      ...figureDefaults(node.attrs["figure-defaults"]),
    ]),
  };
}

function figureDefaults(
  json: string | undefined,
): ReadonlyMap<string, FigureDefault> {
  const out = new Map<string, FigureDefault>();
  let values: unknown;
  try {
    values = JSON.parse(json || "null");
  } catch {
    return out;
  }
  if (typeof values !== "object" || values === null) return out;
  const props = figureContract.props as Record<
    string,
    { attribute: string | false; inheritable: boolean } | undefined
  >;
  for (const [prop, value] of Object.entries(values)) {
    const entry = props[prop];
    if (!entry?.inheritable || !entry.attribute) continue;
    if (!["string", "number", "boolean"].includes(typeof value)) continue;
    const text = String(value);
    if (!/["<>]/.test(text)) out.set(entry.attribute, { prop, value, text });
  }
  return out;
}

function withDefaults(
  node: DocNode,
  project: Project,
  parent: string | undefined,
): Record<string, string> {
  const attrs = { ...node.attrs };
  const add: Record<string, string> = {
    ...project.preset?.defaults?.[node.name],
  };
  if (project.figures.size > 0 && node.name === "figure") {
    // A grid's figures get them through the grid.
    if (parent !== "figure-grid")
      for (const [name, { text }] of project.figures) add[name] ??= text;
  } else if (project.figures.size > 0 && node.name === "figure-grid") {
    let own: unknown;
    try {
      own = JSON.parse(node.attrs["figure-defaults"] ?? "{}");
    } catch {
      own = undefined;
    }
    if (typeof own === "object" && own !== null) {
      const merged = { ...own } as Record<string, unknown>;
      for (const [name, { prop, value, text }] of project.figures) {
        merged[prop] ??= value;
        if (name.startsWith("caption-")) add[name] = text;
      }
      attrs["figure-defaults"] = JSON.stringify(merged);
    }
  }
  for (const [name, value] of Object.entries(add)) attrs[name] ??= value;
  return attrs;
}

type Sections = NonNullable<ProjectPreset["sections"]>;

const children = (node: DocNode): (DocNode | RawSegment)[] =>
  node.body?.type === "flow"
    ? node.body.blocks.flatMap((block) =>
        block.type === "component" ? [block.node] : [],
      )
    : node.body?.type === "components"
      ? node.body.children
      : [];

const isNode = (child: DocNode | RawSegment, name?: string): child is DocNode =>
  child.type === "node" && (name === undefined || child.name === name);

const hasSections = (node: DocNode): boolean =>
  children(node).some((child) => isNode(child) && SECTIONS.has(child.name));

const mapFlow = (node: DocNode, map: (list: Block[]) => Block[]): DocNode =>
  node.body?.type === "flow"
    ? { ...node, body: { type: "flow", blocks: map(node.body.blocks) } }
    : node;

/** inc/project.php addSections(). */
function structured(project: DocNode, given: Sections): DocNode {
  const sections: Sections =
    project.attrs.justify === undefined
      ? given
      : {
          ...given,
          body: {
            name: given.body.name,
            attributes: Object.fromEntries(
              Object.entries(given.body.attributes).filter(
                ([name]) => name !== "justify",
              ),
            ),
          },
        };
  const hasTabs = children(project).some((child) => isNode(child, "tabs"));
  const sectioned = (node: DocNode) =>
    hasSections(node)
      ? node
      : mapFlow(node, (list) => sectionedBlocks(list, sections));
  const next = mapFlow(project, (list) =>
    list.map((block) => {
      if (block.type !== "component") return block;
      const { node } = block;
      if (node.name === "project-header" && !hasSections(node))
        return {
          ...block,
          node: mapFlow(node, (inner) => byline(inner, sections)),
        };
      if (node.name === "tabs" && node.body?.type === "components")
        return {
          ...block,
          node: {
            ...node,
            body: {
              type: "components" as const,
              children: node.body.children.map((child) =>
                isNode(child, "tab") ? sectioned(child) : child,
              ),
            },
          },
        };
      return block;
    }),
  );
  return hasTabs ? next : sectioned(next);
}

const section = (spec: Sections[keyof Sections], inner: Block[]): Block => ({
  type: "component",
  node: {
    type: "node",
    name: spec.name,
    attrs: { ...spec.attributes },
    body: { type: "flow", blocks: inner },
  },
});

function sectionedBlocks(list: Block[], sections: Sections): Block[] {
  const out: Block[] = [];
  let run: Block[] = [];
  const flush = () => {
    if (run.length > 0) out.push(section(sections.body, run));
    run = [];
  };
  for (const block of list) {
    const name = block.type === "component" ? block.node.name : "";
    if (name !== "bibliography" && name !== "project-header") {
      run.push(block);
      continue;
    }
    flush();
    out.push(
      name === "bibliography" ? section(sections.references, [block]) : block,
    );
  }
  flush();
  return out;
}

function byline(list: Block[], sections: Sections): Block[] {
  const [title, ...rest] = list;
  const isTitle =
    title?.type === "heading" ||
    (title?.type === "component" &&
      title.node.name === "text" &&
      HEADING_TAG.test(title.node.attrs.as ?? ""));
  if (!isTitle || rest.length === 0) return list;
  if (rest.some((block) => block.type === "heading")) return list;
  return [title, section(sections.byline, rest)];
}
