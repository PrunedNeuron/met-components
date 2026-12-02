import { useCallback, useMemo, useReducer } from "react";
import type { DocDocument, DocNode } from "../model/docNode";
import {
  duplicateChild,
  firstPathOf,
  insertChild,
  moveChild,
  type NodePath,
  nodeAt,
  pathKey,
  removeChild,
  setAttr,
  setBody,
} from "../model/edit";
import { type Diagnostic, parseDokuWiki } from "../model/parse";
import { type DocOutputs, renderDocument } from "../model/pipeline";

/**
 * The one state behind a builder: a single `DocDocument`. Controls,
 * structure editing, presets and DokuWiki source editing all change this
 * document; the preview and all three code tabs are derived from it
 * (`renderDocument`), so they can never disagree.
 *
 * Source editing keeps three things apart:
 * - `source`: the reader's own text, shown verbatim while they edit it;
 * - `doc`: the last VALID parse of it (a parse error never replaces it);
 * - `sourceDiagnostics`: why the current text does not parse.
 * Changing any control re-prints the source canonically.
 */
export type BuilderState = {
  doc: DocDocument;
  /** Verbatim DokuWiki text while source-editing; null when canonical. */
  source: string | null;
  sourceDiagnostics: Diagnostic[];
  selected: NodePath | null;
  presetId: string | null;
  /** The document a reset returns to. */
  initial: { doc: DocDocument; presetId: string | null };
};

type Action =
  | { type: "load"; doc: DocDocument; presetId: string | null; focus?: string }
  | {
      type: "edit";
      update: (doc: DocDocument) => DocDocument;
      /** How a structural edit moves the selected node's path. */
      remap?: (selected: NodePath) => NodePath | null;
    }
  | { type: "source"; text: string }
  | { type: "select"; path: NodePath | null }
  | { type: "reset"; focus?: string };

function reducer(state: BuilderState, action: Action): BuilderState {
  switch (action.type) {
    case "load":
      return {
        doc: action.doc,
        source: null,
        sourceDiagnostics: [],
        selected: action.focus
          ? (firstPathOf(action.doc, action.focus) ?? null)
          : null,
        presetId: action.presetId,
        initial: state.initial,
      };
    case "edit":
      return {
        ...state,
        doc: action.update(state.doc),
        selected:
          state.selected && action.remap
            ? action.remap(state.selected)
            : state.selected,
        source: null,
        sourceDiagnostics: [],
        presetId: null,
      };
    case "source": {
      const parsed = parseDokuWiki(action.text);
      if (!parsed.ok) {
        return {
          ...state,
          source: action.text,
          sourceDiagnostics: parsed.diagnostics,
        };
      }
      // Text that parses to the document already shown (whitespace the
      // model ignores, or fixing a typo back) keeps its identity, so
      // nothing downstream recompiles or re-mounts.
      const doc =
        JSON.stringify(parsed.doc) === JSON.stringify(state.doc)
          ? state.doc
          : parsed.doc;
      const stillValid =
        state.selected && nodeAt(doc, state.selected) ? state.selected : null;
      return {
        ...state,
        doc,
        source: action.text,
        sourceDiagnostics: parsed.diagnostics,
        selected: stillValid,
        presetId: null,
      };
    }
    case "select":
      return { ...state, selected: action.path };
    case "reset":
      return reducer(state, {
        type: "load",
        doc: state.initial.doc,
        presetId: state.initial.presetId,
        ...(action.focus ? { focus: action.focus } : {}),
      });
  }
}

export function parseOrThrow(markup: string): DocDocument {
  const parsed = parseDokuWiki(markup);
  if (!parsed.ok) {
    throw new Error(
      `Documentation example does not parse: ${parsed.diagnostics.map((d) => d.message).join("; ")}`,
    );
  }
  return parsed.doc;
}

export function useBuilderState(
  initialMarkup: string,
  presetId: string | null,
  focus: string,
) {
  const [state, dispatch] = useReducer(reducer, undefined, (): BuilderState => {
    const doc = parseOrThrow(initialMarkup);
    return {
      doc,
      source: null,
      sourceDiagnostics: [],
      selected: firstPathOf(doc, focus) ?? null,
      presetId,
      initial: { doc, presetId },
    };
  });

  // Keyed on whether the source is canonical, not on the source text: a
  // keystroke that leaves the last valid document unchanged (including
  // every keystroke while the text does not parse) must not recompile it.
  const canonical = state.source === null;
  const outputs: DocOutputs = useMemo(
    () => renderDocument(state.doc, { checkExpressible: canonical }),
    [state.doc, canonical],
  );

  const selectedNode: DocNode | undefined = state.selected
    ? nodeAt(state.doc, state.selected)
    : undefined;

  const actions = useMemo(
    () => ({
      load: (markup: string, id: string | null) =>
        dispatch({
          type: "load",
          doc: parseOrThrow(markup),
          presetId: id,
          focus,
        }),
      select: (path: NodePath | null) => dispatch({ type: "select", path }),
      editSource: (text: string) => dispatch({ type: "source", text }),
      reset: () => dispatch({ type: "reset", focus }),
    }),
    [focus],
  );

  // Apply edits in the reducer against its current document. This keeps ops
  // stable for memoized controls and preserves consecutive edits in one event.
  const edit = useCallback(
    (
      fn: (doc: DocDocument) => DocDocument,
      remap?: (selected: NodePath) => NodePath | null,
    ) =>
      dispatch({
        type: "edit",
        update: fn,
        ...(remap ? { remap } : {}),
      }),
    [],
  );

  const ops = useMemo(
    () => ({
      setAttr: (path: NodePath, attribute: string, value: string | undefined) =>
        edit((d) => setAttr(d, path, attribute, value)),
      setBody: (path: NodePath, body: DocNode["body"]) =>
        edit((d) => setBody(d, path, body)),
      insertChild: (path: NodePath, index: number, child: DocNode) =>
        edit(
          (d) => insertChild(d, path, index, child),
          remapChild(path, (k) => (k >= index ? k + 1 : k)),
        ),
      removeChild: (path: NodePath, index: number) =>
        edit(
          (d) => removeChild(d, path, index),
          remapChild(path, (k) => (k === index ? null : k > index ? k - 1 : k)),
        ),
      moveChild: (path: NodePath, from: number, to: number) =>
        edit(
          (d) => moveChild(d, path, from, to),
          remapChild(path, (k) => {
            if (k === from) return to;
            if (from < to && k > from && k <= to) return k - 1;
            if (to < from && k >= to && k < from) return k + 1;
            return k;
          }),
        ),
      duplicateChild: (path: NodePath, index: number) =>
        edit(
          (d) => duplicateChild(d, path, index),
          remapChild(path, (k) => (k > index ? k + 1 : k)),
        ),
      replace: (doc: DocDocument) => edit(() => doc),
    }),
    [edit],
  );

  return { state, outputs, selectedNode, actions, ops };
}

/**
 * The selection follows the node it pointed at through an edit of
 * `parent`'s children: `map` turns the old child index into the new one,
 * or null when that child was removed (the parent is selected instead).
 * Selections elsewhere are unchanged.
 */
function remapChild(
  parent: NodePath,
  map: (index: number) => number | null,
): (selected: NodePath) => NodePath | null {
  return (selected) => {
    const step = selected[parent.length];
    if (
      step?.kind !== "child" ||
      pathKey(selected.slice(0, parent.length)) !== pathKey(parent)
    ) {
      return selected;
    }
    const index = map(step.index);
    if (index === null) return parent.length ? parent : null;
    return [
      ...parent,
      { kind: "child", index },
      ...selected.slice(parent.length + 1),
    ];
  };
}
