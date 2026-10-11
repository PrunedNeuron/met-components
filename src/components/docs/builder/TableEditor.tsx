import { boolAttr } from "../model/attrs";
import { type DocDocument, type DocNode, node } from "../model/docNode";
import {
  insertChild,
  type NodePath,
  nodeAt,
  pathKey,
  removeChild,
  updateAt,
} from "../model/edit";
import { printDokuWiki } from "../model/printDokuWiki";

const SECTIONS = ["table-head", "table-body", "table-foot"] as const;
type SectionName = (typeof SECTIONS)[number];

const cell = (header: boolean, text: string): DocNode =>
  node("table-cell", header ? { header: "true" } : {}, {
    type: "phrasing",
    inlines: text ? [{ type: "text", text }] : [],
  });

const row = (cells: DocNode[]): DocNode =>
  node("table-row", {}, { type: "components", children: cells });

function childrenOf(n: DocNode | undefined): DocNode[] {
  return n?.body?.type === "components"
    ? n.body.children.filter((c): c is DocNode => c.type === "node")
    : [];
}

function cellText(c: DocNode): string {
  return c.body?.type === "phrasing"
    ? printDokuWiki({
        blocks: [{ type: "paragraph", inlines: c.body.inlines }],
      }).code
    : "";
}

/** Width of a row in grid columns (sum of colspans). */
const rowWidth = (r: DocNode) =>
  childrenOf(r).reduce(
    (w, c) => w + Math.max(1, Number.parseInt(c.attrs.colspan ?? "1", 10) || 1),
    0,
  );

/**
 * The composed `<met table>` as an editable grid: head, body and foot
 * sections, rows and cells laid out with their real spans. Selecting a
 * cell opens its inspector (contract-generated controls for every
 * `table-cell` attribute plus its inline content) in the panel below.
 */
export function TableEditor({
  doc,
  tablePath,
  selected,
  onSelect,
  replace,
}: {
  doc: DocDocument;
  tablePath: NodePath;
  selected: NodePath | null;
  onSelect: (path: NodePath) => void;
  replace: (doc: DocDocument) => void;
}) {
  const table = nodeAt(doc, tablePath);
  if (table?.body?.type !== "components") return null;
  const sections = table.body.children;
  const selectedKey = selected ? pathKey(selected) : "";

  const sectionIndex = (name: SectionName) =>
    sections.findIndex((s) => s.type === "node" && s.name === name);
  const columns = Math.max(
    1,
    ...sections.flatMap((s) =>
      s.type === "node" ? childrenOf(s).map(rowWidth) : [],
    ),
  );

  const addSection = (name: SectionName) => {
    // Keep head / body / foot order.
    const order = SECTIONS.indexOf(name);
    let at = sections.length;
    sections.forEach((s, i) => {
      if (
        s.type === "node" &&
        SECTIONS.indexOf(s.name as SectionName) > order &&
        at === sections.length
      )
        at = i;
    });
    const header = name === "table-head";
    const section = node(
      name,
      {},
      {
        type: "components",
        children: [
          row(
            Array.from({ length: columns }, (_, i) =>
              cell(header, header ? `Column ${i + 1}` : ""),
            ),
          ),
        ],
      },
    );
    replace(insertChild(doc, tablePath, at, section));
  };

  const addRow = (sectionPos: number) => {
    const sectionPath: NodePath = [
      ...tablePath,
      { kind: "child", index: sectionPos },
    ];
    const section = nodeAt(doc, sectionPath);
    const rows = childrenOf(section);
    const header = section?.name === "table-head";
    const cells = Array.from({ length: columns }, (_, i) =>
      i === 0 && !header && section?.name === "table-body"
        ? cell(true, `Row ${rows.length + 1}`)
        : cell(header, ""),
    );
    if (cells[0] && section?.name === "table-body")
      cells[0].attrs.scope = "row";
    replace(insertChild(doc, sectionPath, rows.length, row(cells)));
  };

  const addColumn = () => {
    let next = doc;
    sections.forEach((s, si) => {
      if (s.type !== "node") return;
      childrenOf(s).forEach((r, ri) => {
        const rowPath: NodePath = [
          ...tablePath,
          { kind: "child", index: si },
          { kind: "child", index: ri },
        ];
        const header = s.name === "table-head";
        next = insertChild(
          next,
          rowPath,
          childrenOf(r).length,
          cell(header, header ? `Column ${columns + 1}` : ""),
        );
      });
    });
    replace(next);
  };

  const removeLastColumn = () => {
    let next = doc;
    sections.forEach((s, si) => {
      if (s.type !== "node") return;
      childrenOf(s).forEach((r, ri) => {
        const n = childrenOf(r).length;
        if (n <= 1) return;
        const rowPath: NodePath = [
          ...tablePath,
          { kind: "child", index: si },
          { kind: "child", index: ri },
        ];
        next = removeChild(next, rowPath, n - 1);
      });
    });
    replace(next);
  };

  return (
    <div className="mcb-table-editor">
      <table aria-label="Table structure">
        {sections.map((s, si) => {
          if (s.type !== "node") return null;
          const sectionPath: NodePath = [
            ...tablePath,
            { kind: "child", index: si },
          ];
          const Section =
            s.name === "table-head"
              ? "thead"
              : s.name === "table-foot"
                ? "tfoot"
                : "tbody";
          return (
            <Section key={pathKey(sectionPath)}>
              <tr>
                <td colSpan={columns + 1} className="mcb-section-label">
                  {s.name.replace("table-", "")}
                  <button
                    type="button"
                    className="mcb-button mcb-button--quiet"
                    onClick={() => addRow(si)}
                    aria-label={`Add a row to the table ${s.name.replace("table-", "")}`}
                  >
                    + row
                  </button>
                  {(s.name !== "table-body" ||
                    sections.filter(
                      (x) => x.type === "node" && x.name === "table-body",
                    ).length > 1) && (
                    <button
                      type="button"
                      className="mcb-button mcb-button--quiet mcb-button--danger"
                      onClick={() => replace(removeChild(doc, tablePath, si))}
                      aria-label={`Remove the table ${s.name.replace("table-", "")}`}
                    >
                      remove
                    </button>
                  )}
                </td>
              </tr>
              {childrenOf(s).map((r, ri) => {
                const rowPath: NodePath = [
                  ...sectionPath,
                  { kind: "child", index: ri },
                ];
                return (
                  <tr key={pathKey(rowPath)}>
                    {childrenOf(r).map((c, ci) => {
                      const cellPath: NodePath = [
                        ...rowPath,
                        { kind: "child", index: ci },
                      ];
                      const header =
                        c.attrs.header !== undefined &&
                        boolAttr(c.attrs.header);
                      const Cell = header ? "th" : "td";
                      const colSpan =
                        Number.parseInt(c.attrs.colspan ?? "1", 10) || 1;
                      const rowSpan =
                        Number.parseInt(c.attrs.rowspan ?? "1", 10) || 1;
                      const text = cellText(c);
                      return (
                        <Cell
                          key={pathKey(cellPath)}
                          colSpan={colSpan}
                          rowSpan={rowSpan}
                        >
                          <button
                            type="button"
                            className="mcb-cell"
                            aria-current={pathKey(cellPath) === selectedKey}
                            onClick={() => onSelect(cellPath)}
                            title={text}
                            aria-label={`Cell ${ri + 1}.${ci + 1} (${s.name.replace("table-", "")}): ${text || "empty"}`}
                          >
                            {text || "·"}
                          </button>
                        </Cell>
                      );
                    })}
                    <td style={{ minWidth: 0, border: 0 }}>
                      <button
                        type="button"
                        className="mcb-button mcb-button--quiet mcb-button--danger"
                        aria-label={`Remove row ${ri + 1} of the table ${s.name.replace("table-", "")}`}
                        onClick={() =>
                          replace(removeChild(doc, sectionPath, ri))
                        }
                      >
                        ✕
                      </button>
                    </td>
                  </tr>
                );
              })}
            </Section>
          );
        })}
      </table>
      <div className="mcb-children-actions">
        <button type="button" className="mcb-button" onClick={addColumn}>
          Add column
        </button>
        <button
          type="button"
          className="mcb-button"
          onClick={removeLastColumn}
          disabled={columns <= 1}
        >
          Remove last column
        </button>
        {sectionIndex("table-head") === -1 && (
          <button
            type="button"
            className="mcb-button"
            onClick={() => addSection("table-head")}
          >
            Add head
          </button>
        )}
        {sectionIndex("table-foot") === -1 && (
          <button
            type="button"
            className="mcb-button"
            onClick={() => addSection("table-foot")}
          >
            Add foot
          </button>
        )}
      </div>
    </div>
  );
}

/** The path of the nearest enclosing composed `<met table>`, if any. */
export function tablePathFor(
  doc: DocDocument,
  path: NodePath | null,
): NodePath | null {
  if (!path) return null;
  for (let i = path.length; i > 0; i--) {
    const candidate = path.slice(0, i);
    const n = nodeAt(doc, candidate);
    if (n?.name === "table" && n.body?.type === "components") return candidate;
  }
  return null;
}

export { updateAt };
