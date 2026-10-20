import { useId, useState } from "react";
import { DESCRIPTORS } from "../descriptors";
import { componentInfo } from "../model/contractIndex";
import type { DocBody, DocDocument, DocNode, Inline } from "../model/docNode";
import { listNodes, type NodePath, pathKey } from "../model/edit";
import { parseDokuWiki } from "../model/parse";
import { printDokuWiki } from "../model/printDokuWiki";

function nodeLabel(node: DocNode): string {
  const a = node.attrs;
  return (
    a.title ??
    a.label ??
    a.id ??
    a.ref ??
    a.target ??
    a.tex ??
    a.alt ??
    a.src ??
    ""
  );
}

/**
 * The component tree of the current document. Selecting an entry edits
 * that node's props; container nodes get Add / Move / Duplicate / Remove
 * actions for their children, using the parent descriptor's child
 * templates (the real DokuWiki markup of a new slide, tab, card, ...).
 */
export function StructureEditor({
  doc,
  selected,
  onSelect,
  ops,
}: {
  doc: DocDocument;
  selected: NodePath | null;
  onSelect: (path: NodePath) => void;
  ops: {
    insertChild: (path: NodePath, index: number, child: DocNode) => void;
    removeChild: (path: NodePath, index: number) => void;
    moveChild: (path: NodePath, from: number, to: number) => void;
    duplicateChild: (path: NodePath, index: number) => void;
  };
}) {
  // Table parts are edited in the table grid, not as tree entries.
  const visible = listNodes(doc).filter(
    (n) => !componentInfo(n.node.name)?.partOf,
  );
  const nodeKeys = new Set(listNodes(doc).map((n) => pathKey(n.path)));
  const selectedKey = selected ? pathKey(selected) : "";
  return (
    <ul className="mcb-tree" aria-label="Components in this example">
      {visible.map(({ path, node }) => {
        // Nesting depth: how many of this node's ancestors are components.
        const depth = path.reduce(
          (d, _, i) =>
            i < path.length - 1 && nodeKeys.has(pathKey(path.slice(0, i + 1)))
              ? d + 1
              : d,
          0,
        );
        const parentPath = path.slice(0, -1);
        const last = path.at(-1);
        const parent = listNodes(doc).find(
          (n) => pathKey(n.path) === pathKey(parentPath),
        )?.node;
        const isChild =
          last?.kind === "child" && parent?.body?.type === "components";
        const siblings =
          isChild && parent?.body?.type === "components"
            ? parent.body.children.length
            : 0;
        const index = last?.index ?? 0;
        const title = DESCRIPTORS[node.name]?.title ?? node.name;
        return (
          <li key={pathKey(path)} style={{ paddingLeft: `${depth * 0.9}rem` }}>
            <button
              type="button"
              className="mcb-tree-item"
              aria-current={pathKey(path) === selectedKey}
              aria-label={`${title} ${nodeLabel(node)}`.trim()}
              title={`${title} ${nodeLabel(node)}`.trim()}
              onClick={() => onSelect(path)}
            >
              <code>{title}</code>{" "}
              <span className="mcb-hint">{nodeLabel(node)}</span>
            </button>
            {isChild && (
              <>
                <button
                  type="button"
                  className="mcb-button mcb-button--quiet"
                  aria-label={`Move ${title} ${index + 1} up`}
                  disabled={index === 0}
                  onClick={() => ops.moveChild(parentPath, index, index - 1)}
                >
                  ↑
                </button>
                <button
                  type="button"
                  className="mcb-button mcb-button--quiet"
                  aria-label={`Move ${title} ${index + 1} down`}
                  disabled={index === siblings - 1}
                  onClick={() => ops.moveChild(parentPath, index, index + 1)}
                >
                  ↓
                </button>
                <button
                  type="button"
                  className="mcb-button mcb-button--quiet"
                  aria-label={`Duplicate ${title} ${index + 1}`}
                  onClick={() => ops.duplicateChild(parentPath, index)}
                >
                  ⧉
                </button>
                <button
                  type="button"
                  className="mcb-button mcb-button--quiet mcb-button--danger"
                  aria-label={`Remove ${title} ${index + 1}`}
                  onClick={() => ops.removeChild(parentPath, index)}
                >
                  ✕
                </button>
              </>
            )}
          </li>
        );
      })}
    </ul>
  );
}

/** "Add slide" / "Add tab" / ... for the selected container node. */
export function AddChildActions({
  node,
  path,
  insertChild,
}: {
  node: DocNode;
  path: NodePath;
  insertChild: (path: NodePath, index: number, child: DocNode) => void;
}) {
  const templates = DESCRIPTORS[node.name]?.childTemplates ?? {};
  if (node.body?.type !== "components" || Object.keys(templates).length === 0)
    return null;
  const count = node.body.children.length;
  return (
    <div className="mcb-children-actions">
      {Object.entries(templates).map(([child, template]) => {
        const label = DESCRIPTORS[child]?.title.toLowerCase() ?? child;
        return (
          <button
            key={child}
            type="button"
            className="mcb-button"
            onClick={() => {
              const parsed = parseDokuWiki(template(count));
              const first = parsed.ok ? parsed.doc.blocks[0] : undefined;
              if (first?.type === "component")
                insertChild(path, count, first.node);
            }}
          >
            Add {label}
          </button>
        );
      })}
    </div>
  );
}

/**
 * Editor for a node's own content: a rich or caption body (verbatim
 * text), flow content (DokuWiki markup, parsed into the shared model) or
 * phrasing content (inline markup). Invalid flow/phrasing text is kept in
 * the editor with its error and never replaces the last valid model.
 */
export function BodyEditor({
  node,
  onChange,
}: {
  node: DocNode;
  onChange: (body: DocBody | undefined) => void;
}) {
  const body = node.body;
  const canonical =
    body?.type === "rich" || body?.type === "caption"
      ? body.text
      : body?.type === "flow"
        ? printDokuWiki({ blocks: body.blocks }).code
        : body?.type === "phrasing"
          ? printDokuWiki({
              blocks: [{ type: "paragraph", inlines: body.inlines }],
            }).code
          : null;
  const labelId = useId();
  const [draft, setDraft] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  // A different node (or an external change) resets the draft.
  const [shown, setShown] = useState(canonical);
  if (shown !== canonical) {
    setShown(canonical);
    setDraft(null);
    setError(null);
  }

  if (node.name === "figure" && !body) {
    return (
      <button
        type="button"
        className="mcb-button"
        onClick={() =>
          onChange({
            type: "caption",
            text: "Caption written as body content.",
          })
        }
      >
        Use a body caption
      </button>
    );
  }
  if (canonical === null || !body || body.type === "components") return null;

  const label =
    body.type === "rich"
      ? "Caption (body - wins over the caption attribute)"
      : body.type === "caption"
        ? "Caption body (inline HTML, links, inline math)"
        : body.type === "flow"
          ? "Content (DokuWiki markup)"
          : "Cell content (inline DokuWiki markup)";

  const apply = (text: string) => {
    setDraft(text);
    if (body.type === "rich" || body.type === "caption") {
      setError(null);
      onChange({ type: body.type, text: text.trim() });
      return;
    }
    if (body.type === "flow") {
      if (text.trim() === "") {
        setError(null);
        onChange({ type: "flow", blocks: [] });
        return;
      }
      // Parsed inside its own component, as on the page: nested containers
      // bring their own </met>, but a </met> that closes this component
      // early leaves content after it - which is rejected, not dropped.
      const parsed = parseDokuWiki(`<met ${node.name}>\n${text}\n</met>`);
      if (!parsed.ok) {
        setError(parsed.diagnostics.map((d) => d.message).join(" "));
        return;
      }
      const [only, ...rest] = parsed.doc.blocks;
      if (
        rest.length > 0 ||
        only?.type !== "component" ||
        only.node.name !== node.name ||
        only.node.body?.type !== "flow"
      ) {
        setError(
          `A </met> here would close this ${node.name} early; the content after it would fall outside.`,
        );
        return;
      }
      setError(null);
      onChange({ type: "flow", blocks: only.node.body.blocks });
      return;
    }
    // A </met> would end the cell early on a real page; the rest would be
    // lost, so it is rejected rather than silently cut.
    if (/<\/met>/.test(text)) {
      setError("A </met> would close this cell early.");
      return;
    }
    const parsed = parseDokuWiki(`<met table-cell>${text}</met>`);
    const first = parsed.ok ? parsed.doc.blocks[0] : undefined;
    if (
      (parsed.ok && parsed.doc.blocks.length !== 1) ||
      first?.type !== "component" ||
      first.node.body?.type !== "phrasing"
    ) {
      setError(
        parsed.ok
          ? "Cell content must be inline text."
          : parsed.diagnostics.map((d) => d.message).join(" "),
      );
      return;
    }
    setError(null);
    onChange({
      type: "phrasing",
      inlines: first.node.body.inlines as Inline[],
    });
  };

  return (
    <div className="mcb-field">
      <span className="mcb-label" id={labelId}>
        {label}
      </span>
      <textarea
        className="mcb-textarea"
        aria-labelledby={labelId}
        aria-invalid={error !== null}
        rows={body.type === "flow" ? 6 : 3}
        value={draft ?? canonical}
        onChange={(e) => apply(e.target.value)}
      />
      {error && (
        <p className="mcb-msg mcb-msg--error">
          {error} The preview keeps the last valid content.
        </p>
      )}
      {body.type === "caption" && (
        <button
          type="button"
          className="mcb-button mcb-button--quiet"
          onClick={() => onChange(undefined)}
        >
          Remove body caption
        </button>
      )}
    </div>
  );
}
