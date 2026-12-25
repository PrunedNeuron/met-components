import type { Meta, StoryObj } from "@storybook/react-vite";
import { type JSX, useMemo } from "react";
import {
  parseAttributeValue,
  stringifyPropValue,
} from "../../../custom-elements/propCoercion";
import { contractToArgTypes } from "../contractToArgTypes";
import { descriptor } from "../descriptors";
import type { DocExample } from "../descriptors/types";
import { requireInfo } from "../model/contractIndex";
import type { DocDocument } from "../model/docNode";
import { firstPathOf, nodeAt, setAttr } from "../model/edit";
import { type DocOutputs, renderDocument } from "../model/pipeline";
import { Preview } from "./Preview";
import { parseOrThrow } from "./useBuilderState";

/**
 * Shared CSF helpers: every component's stories are thin declarations
 * over its documentation descriptor. A story mounts the REAL custom
 * elements through the same compile/mount pipeline as the builder; the
 * Controls panel edits the focus component's attributes (contract
 * argTypes); the Code panel shows the generated React for the current
 * args.
 */

type Args = Record<string, unknown>;

/** Typed story args from a node's raw attributes. */
function argsFromAttrs(name: string, attrs: Record<string, string>): Args {
  const info = requireInfo(name);
  // Every prop is listed (unset ones as undefined) so a story's args fully
  // replace the meta's instead of inheriting values from another example.
  const args: Args = {};
  for (const p of info.props) {
    const raw = attrs[p.attribute];
    args[p.prop] =
      raw === undefined ? undefined : parseAttributeValue(p.entry.kind, raw);
  }
  return args;
}

/** The example document with the focus node's attributes replaced by `args`. */
function applyArgs(name: string, example: DocExample, args: Args): DocDocument {
  let doc = parseOrThrow(example.markup);
  const path = firstPathOf(doc, name);
  if (!path) return doc;
  const node = nodeAt(doc, path);
  const info = requireInfo(name);
  for (const p of info.props) {
    const value = args[p.prop];
    const raw = stringifyPropValue(p.entry.kind, value);
    // Boolean `true` is written as the bare attribute (stringify gives "").
    const attr = raw === "" && p.entry.kind === "boolean" ? "true" : raw;
    if (attr === null) {
      if (node?.attrs[p.attribute] !== undefined)
        doc = setAttr(doc, path, p.attribute, undefined);
    } else if (node?.attrs[p.attribute] !== attr) {
      doc = setAttr(doc, path, p.attribute, attr);
    }
  }
  return doc;
}

// The canvas and the docs source panel both need the same compiled story
// for the same args; one small cache means one compile per args change.
const storyCache = new Map<string, DocOutputs>();
function renderStory(
  name: string,
  example: DocExample,
  args: Args,
): DocOutputs {
  const key = `${name}\u0000${example.id}\u0000${JSON.stringify(args)}`;
  let outputs = storyCache.get(key);
  if (!outputs) {
    outputs = renderDocument(applyArgs(name, example, args), {
      checkExpressible: false,
    });
    if (storyCache.size >= 50) {
      const oldest = storyCache.keys().next().value;
      if (oldest !== undefined) storyCache.delete(oldest);
    }
    storyCache.set(key, outputs);
  }
  return outputs;
}

function StoryCanvas({
  name,
  example,
  args,
}: {
  name: string;
  example: DocExample;
  args: Args;
}) {
  const outputs = useMemo(
    () => renderStory(name, example, args),
    [name, example, args],
  );
  return (
    <div
      className="mcb sb-unstyled"
      style={{ margin: 0, border: 0, overflow: "visible" }}
    >
      <Preview
        nodes={outputs.compiled.nodes}
        controls={false}
        minHeight={0}
        window={example.window}
        page
      />
    </div>
  );
}

function exampleOf(name: string, id?: string): DocExample {
  const d = descriptor(name);
  const all = [...d.presets, d.quickStart, ...d.examples];
  const found = id
    ? all.find((e) => e.id === id)
    : (d.presets[0] ?? d.quickStart);
  if (!found) throw new Error(`No example "${id}" for ${name}`);
  return found;
}

/** Storybook title of a component: `Components/<category>/<title>`. */
function componentTitle(name: string): string {
  const d = descriptor(name);
  return `Components/${d.category}/${d.title}`;
}

/**
 * The CSF meta for a component. `focus` is the component whose attributes
 * the Controls panel edits (the component itself; for a structural child
 * page, still the child - shown inside its parent's example).
 */
export function componentMeta(name: string): Meta {
  const base = exampleOf(name);
  const doc = parseOrThrow(base.markup);
  const path = firstPathOf(doc, name);
  const attrs = path ? (nodeAt(doc, path)?.attrs ?? {}) : {};
  return {
    title: componentTitle(name),
    parameters: {
      layout: "padded",
      docs: {
        codePanel: true,
        source: {
          language: "tsx",
          transform: (
            _code: string,
            ctx: { args: Args; parameters: { metExample?: DocExample } },
          ) => {
            const ex = ctx.parameters.metExample ?? base;
            // Page metadata renders nothing, in React or HTML: show the wiki
            // markup the controls edit instead of an empty panel.
            const outputs = renderStory(name, ex, ctx.args);
            return (outputs.html && outputs.react) || outputs.dokuwiki;
          },
        },
      },
      metExample: base,
    },
    argTypes: contractToArgTypes(requireInfo(name).contract),
    args: argsFromAttrs(name, attrs),
    render: (args, ctx) => (
      <StoryCanvas
        name={name}
        example={(ctx.parameters.metExample as DocExample | undefined) ?? base}
        args={args}
      />
    ),
  };
}

/** A story showing one descriptor example, with the Controls panel bound to its focus node. */
export function exampleStory(
  name: string,
  id: string,
  overrides: StoryObj = {},
): StoryObj {
  const example = exampleOf(name, id);
  const doc = parseOrThrow(example.markup);
  const path = firstPathOf(doc, name);
  const attrs = path ? (nodeAt(doc, path)?.attrs ?? {}) : {};
  return {
    name: example.title,
    args: argsFromAttrs(name, attrs),
    ...overrides,
    parameters: { metExample: example, ...overrides.parameters },
  };
}

/** Renders a story inside a fixed-width container - how responsive behavior is shown without the viewport addon. */
export function atWidth(px: number) {
  return (Story: () => JSX.Element) => (
    <div
      style={{
        width: px,
        maxWidth: "100%",
        outline: "1px dashed #c7ccd4",
        outlineOffset: 4,
      }}
    >
      <Story />
    </div>
  );
}
