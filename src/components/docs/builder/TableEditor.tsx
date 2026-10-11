import { boolAttr } from "../model/attrs";
import { type DocDocument, type DocNode, node } from "../model/docNode";
import {
  insertChild,
  type NodePath,
  nodeAt,
  pathKey,
  removeChild,
  setAttr,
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
  return indexedChildren(n).map((c) => c.node);
}

/**
 * Component children with their index in the body. Paths must use that
 * index: source-edited markup can keep raw segments (stray text) between
 * rows or cells, which the grid does not show but the body still holds.
 */
function indexedChildren(
  n: DocNode | undefined,
): { node: DocNode; index: number }[] {
  if (n?.body?.type !== "components") return [];
  return n.body.children.flatMap((c, index) =>
    c.type === "node" ? [{ node: c, index }] : [],
  );
}

/** Number of body children, raw segments included (an append index). */
const bodyLength = (n: DocNode | undefined) =>
  n?.body?.type === "components" ? n.body.children.length : 0;

const spanOf = (c: DocNode) =>
  Math.max(1, Number.parseInt(c.attrs.colspan ?? "1", 10) || 1);

function cellText(c: DocNode): string {
  return c.body?.type === "phrasing"
    ? printDokuWiki({
        blocks: [{ type: "paragraph", inlines: c.body.inlines }],
      }).code
    : "";
}

const rowspanOf = (c: DocNode) =>
  Math.max(1, Number.parseInt(c.attrs.rowspan ?? "1", 10) || 1);

type PlacedCell = {
  /** Body index of the row and of the cell (paths). */
  rowIndex: number;
  cellIndex: number;
  /** First logical column, and how many it spans. */
  col: number;
  span: number;
};

/**
 * Lays a section's cells out on the logical grid the way an HTML table
 * does: each cell takes the next column not already occupied by a cell
 * spanning down from an earlier row. Returns the placed cells and each
 * row's logical width (including columns covered from above).
 */
function layoutSection(section: DocNode): {
  cells: PlacedCell[];
  widths: number[];
} {
  const occupied: boolean[][] = [];
  const cells: PlacedCell[] = [];
  const rows = indexedChildren(section);
  rows.forEach(({ node: row, index: rowIndex }, r) => {
    occupied[r] ??= [];
    let col = 0;
    for (const { node: cell, index: cellIndex } of indexedChildren(row)) {
      while (occupied[r]?.[col]) col++;
      const span = spanOf(cell);
      const down = Math.min(rowspanOf(cell), rows.length - r);
      for (let dr = 0; dr < down; dr++) {
        occupied[r + dr] ??= [];
        for (let dc = 0; dc < span; dc++) {
          (occupied[r + dr] as boolean[])[col + dc] = true;
        }
      }
      cells.push({ rowIndex, cellIndex, col, span });
      col += span;
    }
  });
  const widths = rows.map((_, r) => (occupied[r] ?? []).length);
  return { cells, widths };
}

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
      s.type === "node" ? layoutSection(s).widths : [],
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
    replace(insertChild(doc, sectionPath, bodyLength(section), row(cells)));
  };

  const addColumn = () => {
    let next = doc;
    sections.forEach((s, si) => {
      if (s.type !== "node") return;
      indexedChildren(s).forEach(({ node: r, index: ri }) => {
        const rowPath: NodePath = [
          ...tablePath,
          { kind: "child", index: si },
          { kind: "child", index: ri },
        ];
        const header = s.name === "table-head";
        next = insertChild(
          next,
          rowPath,
          bodyLength(r),
          cell(header, header ? `Column ${columns + 1}` : ""),
        );
      });
    });
    replace(next);
  };

  // Removes the last logical column: every cell covering it - including
  // one spanning down from an earlier row - loses one column of span, or
  // is removed if it spans one. Removals run from the last cell back, so
  // earlier indexes stay valid.
  const removeLastColumn = () => {
    if (columns <= 1) return;
    const last = columns - 1;
    let next = doc;
    sections.forEach((s, si) => {
      if (s.type !== "node") return;
      const covering = layoutSection(s)
        .cells.filter((c) => c.col <= last && last < c.col + c.span)
        .sort((a, b) => b.rowIndex - a.rowIndex || b.cellIndex - a.cellIndex);
      for (const c of covering) {
        const rowPath: NodePath = [
          ...tablePath,
          { kind: "child", index: si },
          { kind: "child", index: c.rowIndex },
        ];
        next =
          c.span > 1
            ? setAttr(
                next,
                [...rowPath, { kind: "child", index: c.cellIndex }],
                "colspan",
                c.span === 2 ? undefined : String(c.span - 1),
              )
            : removeChild(next, rowPath, c.cellIndex);
      }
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
              {indexedChildren(s).map(({ node: r, index: rowIndex }, ri) => {
                const rowPath: NodePath = [
                  ...sectionPath,
                  { kind: "child", index: rowIndex },
                ];
                return (
                  <tr key={pathKey(rowPath)}>
                    {indexedChildren(r).map(
                      ({ node: c, index: cellIndex }, ci) => {
                        const cellPath: NodePath = [
                          ...rowPath,
                          { kind: "child", index: cellIndex },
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
                      },
                    )}
                    <td style={{ minWidth: 0, border: 0 }}>
                      <button
                        type="button"
                        className="mcb-button mcb-button--quiet mcb-button--danger"
                        aria-label={`Remove row ${ri + 1} of the table ${s.name.replace("table-", "")}`}
                        onClick={() =>
                          replace(removeChild(doc, sectionPath, rowIndex))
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
