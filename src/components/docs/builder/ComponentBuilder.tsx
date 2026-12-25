import "./builder.css";
import { useCallback, useMemo, useState } from "react";
import { DESCRIPTORS, descriptor, exampleById } from "../descriptors";
import type { DocExample } from "../descriptors/types";
import { InlineCode } from "../InlineCode";
import { componentInfo } from "../model/contractIndex";
import type { DocNode } from "../model/docNode";
import { listNodes, type NodePath, pathKey } from "../model/edit";
import { parseDokuWiki } from "../model/parse";
import { renderSource } from "../model/pipeline";
import { CodePanel } from "./CodePanel";
import { Preview } from "./Preview";
import { PropControls } from "./PropControls";
import {
  AddChildActions,
  BodyEditor,
  StructureEditor,
} from "./StructureEditor";
import { TableEditor, tablePathFor } from "./TableEditor";
import { useBuilderState } from "./useBuilderState";

const UNSUPPORTED_NOTE =
  "Part of this content is DokuWiki syntax the browser-side compiler does not reproduce, so there is no preview, HTML or React output for it. It is kept exactly as written in the DokuWiki tab.";

/**
 * The interactive builder used on every component page and in the
 * universal playground: one shared state (`useBuilderState`) drives the
 * structure tree, the contract-generated controls, the live preview of
 * the real custom elements, and the DokuWiki / HTML / React code tabs.
 */
export function ComponentBuilder({
  name,
  presets: presetsProp,
  initial,
  title = "Playground",
}: {
  /** Component whose descriptor supplies presets and the initial focus. */
  name: string;
  presets?: DocExample[];
  /** Start from this example instead of the first preset. */
  initial?: DocExample;
  title?: string;
}) {
  const d = descriptor(name);
  const focus = d.contextOf && !d.presets.length ? d.contextOf : name;
  const presets = presetsProp ?? d.presets;
  const start = initial ?? presets[0] ?? d.quickStart;
  // The example being edited: its window stays while its markup changes.
  const [loaded, setLoaded] = useState(start);
  const { state, outputs, selectedNode, actions, ops } = useBuilderState(
    start.markup,
    start.id,
    focus,
  );
  const selected = state.selected;
  const hasStructure = useMemo(
    () =>
      listNodes(state.doc).filter((n) => !componentInfo(n.node.name)?.partOf)
        .length > 1,
    [state.doc],
  );
  const tablePath = tablePathFor(state.doc, selected);
  const { load } = actions;
  const show = useCallback(
    (id: string) => {
      const example = [...d.presets, ...d.examples].find((e) => e.id === id);
      if (!example) return;
      setLoaded(example);
      load(example.markup, example.id);
    },
    [d, load],
  );

  const unsupported = outputs.compiled.unsupported.length > 0;

  return (
    <section
      className="mcb sb-unstyled"
      aria-label={`${d.title} ${title.toLowerCase()}`}
      data-component={name}
    >
      <div className="mcb-header">
        <h3 className="mcb-title">{title}</h3>
        {presets.length > 1 && (
          <fieldset className="mcb-chips" aria-label="Presets">
            {presets.map((p) => (
              <button
                key={p.id}
                type="button"
                className="mcb-chip"
                aria-pressed={state.presetId === p.id}
                onClick={() => {
                  setLoaded(p);
                  actions.load(p.markup, p.id);
                }}
              >
                {p.title}
              </button>
            ))}
          </fieldset>
        )}
        <span className="mcb-spacer" />
        <button
          type="button"
          className="mcb-button"
          onClick={() => {
            setLoaded(start);
            actions.reset();
          }}
        >
          Reset
        </button>
      </div>
      <div className={`mcb-body${d.wide ? " mcb-body--stacked" : ""}`}>
        <div className="mcb-side">
          {hasStructure && (
            <div className="mcb-section">
              <p className="mcb-section-title">Structure</p>
              <StructureEditor
                doc={state.doc}
                selected={selected}
                onSelect={actions.select}
                ops={ops}
              />
            </div>
          )}
          {tablePath && (
            <div className="mcb-section">
              <p className="mcb-section-title">Table</p>
              <TableEditor
                doc={state.doc}
                tablePath={tablePath}
                selected={selected}
                onSelect={actions.select}
                replace={ops.replace}
              />
            </div>
          )}
          {selected && selectedNode ? (
            <NodeInspector
              node={selectedNode}
              path={selected}
              ops={ops}
              onShow={
                selectedNode.name === d.name && !loaded.window?.scroll
                  ? show
                  : undefined
              }
            />
          ) : (
            <div className="mcb-section">
              <p className="mcb-desc">
                Select a component in the structure list to edit its properties.
              </p>
            </div>
          )}
        </div>
        <Preview
          nodes={outputs.compiled.nodes}
          unsupported={unsupported ? UNSUPPORTED_NOTE : null}
          minHeight={260}
          window={loaded.window}
        />
      </div>
      <CodePanel
        dokuwiki={outputs.dokuwiki}
        html={outputs.html}
        react={outputs.react}
        unsupportedReason={unsupported ? UNSUPPORTED_NOTE : null}
        diagnostics={outputs.diagnostics}
        source={state.source}
        sourceDiagnostics={state.sourceDiagnostics}
        onEditSource={actions.editSource}
      />
    </section>
  );
}

function NodeInspector({
  node,
  path,
  ops,
  onShow,
}: {
  node: DocNode;
  path: NodePath;
  onShow?: (exampleId: string) => void;
  ops: ReturnType<typeof useBuilderState>["ops"];
}) {
  const title = DESCRIPTORS[node.name]?.title ?? node.name;
  const setAttribute = useCallback(
    (attribute: string, value: string | undefined) =>
      ops.setAttr(path, attribute, value),
    [ops, path],
  );
  return (
    <div className="mcb-section" data-inspector={node.name}>
      <p className="mcb-section-title">
        {title}{" "}
        <code style={{ textTransform: "none" }}>&lt;met {node.name}&gt;</code>
      </p>
      {/* Keyed by path: a draft belongs to one node, even when another
          node has identical content. */}
      <BodyEditor
        key={pathKey(path)}
        node={node}
        onChange={(body) => ops.setBody(path, body)}
      />
      <AddChildActions node={node} path={path} insertChild={ops.insertChild} />
      <PropControls
        name={node.name}
        attrs={node.attrs}
        hasBody={
          (node.body?.type === "rich" || node.body?.type === "caption") &&
          node.body.text.trim() !== ""
        }
        onShow={onShow}
        onChange={setAttribute}
      />
    </div>
  );
}

/**
 * A static documentation example: the live preview and the three code
 * tabs for one example, from the same pipeline as the builder (no
 * controls). "Edit" swaps in a full builder seeded with this example.
 */
export function Example({
  of,
  example,
  name,
}: {
  /** Global example id, e.g. `"figure/lightbox-zoom"`. */
  of?: string;
  example?: DocExample;
  /** Component the example belongs to (for the builder). */
  name?: string;
}) {
  const resolved = useMemo<DocExample | undefined>(() => {
    if (example) return example;
    try {
      return of ? exampleById(of) : undefined;
    } catch {
      return undefined;
    }
  }, [example, of]);
  const [editing, setEditing] = useState(false);
  const firstComponent = useMemo(
    () => (resolved ? firstComponentOf(resolved.markup) : undefined),
    [resolved],
  );
  if (!resolved) {
    return (
      <p className="mcb-msg mcb-msg--error">
        Unknown documentation example "{of}".
      </p>
    );
  }
  // The builder focuses the example's own component (for guide examples,
  // the first component in it).
  const owner =
    name ??
    (DESCRIPTORS[(of ?? "").split("/")[0] ?? ""]
      ? (of ?? "").split("/")[0]
      : firstComponent) ??
    "";
  if (editing && owner) {
    return (
      <ComponentBuilder
        name={owner}
        initial={resolved}
        presets={[resolved]}
        title={resolved.title}
      />
    );
  }
  return (
    <StaticExample
      example={resolved}
      onEdit={owner ? () => setEditing(true) : undefined}
    />
  );
}

function StaticExample({
  example,
  onEdit,
}: {
  example: DocExample;
  onEdit?: () => void;
}) {
  const out = useMemo(() => renderSource(example.markup), [example.markup]);
  if (!out.doc) {
    return (
      <p className="mcb-msg mcb-msg--error">
        Example "{example.id}" does not parse:{" "}
        {out.diagnostics.map((d) => d.message).join("; ")}
      </p>
    );
  }
  const unsupported = out.compiled.unsupported.length > 0;
  return (
    <section
      className="mcb mcb--example sb-unstyled"
      aria-label={`Example: ${example.title}`}
    >
      <div className="mcb-header">
        <h4 className="mcb-title">{example.title}</h4>
        <span className="mcb-spacer" />
        {onEdit && (
          <button type="button" className="mcb-button" onClick={onEdit}>
            Edit in builder
          </button>
        )}
      </div>
      {example.description && (
        <p className="mcb-example-desc">
          <InlineCode text={example.description} />
        </p>
      )}
      <Preview
        nodes={out.compiled.nodes}
        unsupported={unsupported ? UNSUPPORTED_NOTE : null}
        controls={false}
        minHeight={example.height ?? 80}
        window={example.window}
      />
      <CodePanel
        dokuwiki={out.dokuwiki}
        html={out.html}
        react={out.react}
        unsupportedReason={unsupported ? UNSUPPORTED_NOTE : null}
        diagnostics={out.diagnostics.filter((d) => d.severity !== "info")}
      />
    </section>
  );
}

/** Parsing alone names the first component - no need for the whole
 * render pipeline (compile, print, JSX) that renderSource() runs. */
function firstComponentOf(markup: string): string | undefined {
  const parsed = parseDokuWiki(markup);
  return parsed.ok ? listNodes(parsed.doc)[0]?.node.name : undefined;
}
