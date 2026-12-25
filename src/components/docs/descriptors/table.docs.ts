import {
  type CellSpec,
  FOOTER_TABLE,
  GROUP_COLORS_TABLE,
  GROUPS_TABLE,
  LONG_LABELS_TABLE,
  P4_TABLE,
  RICH_TEXT_TABLE,
  SIMPLE_TABLE,
  SPANS_TABLE,
  STYLED_CELLS_TABLE,
  type TableSpec,
} from "../../table/tableExamples";
import { type DocNode, node } from "../model/docNode";
import { parseDokuWiki } from "../model/parse";
import { printDokuWiki } from "../model/printDokuWiki";
import type { ComponentDocDescriptor } from "./types";

/**
 * The table examples' data (src/components/table/tableExamples.ts) as
 * shared-model nodes: each cell's DokuWiki inline text is parsed by the
 * same parser as everything else, and the composed `<met table>` source is
 * printed by the same printer - no table-specific serializer.
 */
function cellNode(raw: CellSpec | string): DocNode {
  const cell: CellSpec = typeof raw === "string" ? { text: raw } : raw;
  const attrs: Record<string, string> = {};
  if (cell.header) attrs.header = "true";
  if (cell.scope) attrs.scope = cell.scope;
  if (cell.rowspan) attrs.rowspan = String(cell.rowspan);
  if (cell.colspan) attrs.colspan = String(cell.colspan);
  if (cell.align) attrs.align = cell.align;
  if (cell.valign) attrs.valign = cell.valign;
  if (cell.width) attrs.width = cell.width;
  if (cell.nowrap) attrs.nowrap = "true";
  if (cell.background) attrs.background = cell.background;
  if (cell.textColor) attrs["text-color"] = cell.textColor;
  const parsed = parseDokuWiki(`<met table-cell>${cell.text}</met>`);
  const first = parsed.ok ? parsed.doc.blocks[0] : undefined;
  if (first?.type !== "component" || first.node.body?.type !== "phrasing") {
    throw new Error(`table example cell does not parse: ${cell.text}`);
  }
  return node("table-cell", attrs, first.node.body);
}

export function tableSpecToNode(spec: TableSpec): DocNode {
  const sections: DocNode[] = [];
  for (const [key, name] of [
    ["head", "table-head"],
    ["body", "table-body"],
    ["foot", "table-foot"],
  ] as const) {
    const rows = spec[key];
    if (!rows?.length) continue;
    sections.push(
      node(
        name,
        {},
        {
          type: "components",
          children: rows.map((row) =>
            node(
              "table-row",
              {},
              { type: "components", children: row.map(cellNode) },
            ),
          ),
        },
      ),
    );
  }
  return node("table", spec.attrs, { type: "components", children: sections });
}

const tableMarkup = (spec: TableSpec): string =>
  printDokuWiki(tableSpecToNode(spec)).code;

export const tableDocs: ComponentDocDescriptor = {
  name: "table",
  shownIn: {
    stickyHeader: "sticky",
    stickyColumn: "sticky",
  },
  title: "Table",
  wide: true,
  category: "Layout & content",
  summary:
    "A responsive, styled scientific table - grouped headers, spans, per-cell alignment and colors, captions with LaTeX - written as composed parts or as ordinary DokuWiki table syntax.",
  related: ["math", "figure"],
  controls: {
    hoverEffect: { type: "tokens", options: ["row", "cell"] },
  },
  presets: [
    {
      id: "scientific",
      title: "Scientific table (P4)",
      markup: tableMarkup(P4_TABLE),
    },
    { id: "simple", title: "Simple", markup: tableMarkup(SIMPLE_TABLE) },
    {
      id: "spans",
      title: "Row and column spans",
      markup: tableMarkup(SPANS_TABLE),
    },
    { id: "footer", title: "Footer row", markup: tableMarkup(FOOTER_TABLE) },
  ],
  quickStart: {
    id: "quick-start",
    title: "A composed table",
    markup: `<met table caption="Mean values per site.">
<met table-head>
<met table-row>
<met table-cell header scope="col">Site</met>
<met table-cell header scope="col" align="right">Precipitation (mm)</met>
</met>
</met>
<met table-body>
<met table-row>
<met table-cell header scope="row">Bonn</met>
<met table-cell align="right">642</met>
</met>
<met table-row>
<met table-cell header scope="row">Leipzig</met>
<met table-cell align="right">512</met>
</met>
</met>
</met>`,
  },
  examples: [
    {
      id: "styled-cells",
      title: "Cell colors, widths and alignment",
      markup: tableMarkup(STYLED_CELLS_TABLE),
    },
    {
      id: "rich-text",
      title: "Formatting, links and LaTeX in cells",
      markup: tableMarkup(RICH_TEXT_TABLE),
    },
    { id: "groups", title: "Column groups", markup: tableMarkup(GROUPS_TABLE) },
    {
      id: "group-colors",
      title: "Explicit group colors",
      markup: tableMarkup(GROUP_COLORS_TABLE),
    },
    {
      id: "long-labels",
      title: "Long row labels",
      markup: tableMarkup(LONG_LABELS_TABLE),
    },
    {
      id: "legacy-syntax",
      title: "Legacy DokuWiki table syntax",
      description:
        "Ordinary DokuWiki tables (`^ header ^`, `| cell |`, `::: ` for row spans, an empty cell for column spans) work inside <met table> too; the two forms cannot be mixed in one table.",
      markup: `<met table variant="academic" caption="Legacy syntax inside met table.">
^ Site ^ Mean ^ Max ^
| Bonn | 642 | 780 |
| Leipzig | 512 | 690 |
</met>`,
    },
    {
      id: "responsive-stack",
      title: "Stacked rows on a phone",
      description:
        'Below `stack-below` (the table\'s own width, `md` = 40rem by default) each row becomes a block of label/value pairs, labelled from the header. `responsive="auto"` (the default) does this for simple one-tier tables; grouped tables keep scrolling.',
      markup: tableMarkup({
        ...SIMPLE_TABLE,
        attrs: { ...SIMPLE_TABLE.attrs, responsive: "stack" },
      }),
    },
    {
      id: "responsive-cards",
      title: "Cards on a phone",
      description: "Like `stack`, with every row on its own card.",
      markup: tableMarkup({
        ...SIMPLE_TABLE,
        attrs: { ...SIMPLE_TABLE.attrs, responsive: "cards" },
      }),
    },
    {
      id: "responsive-priority",
      title: "Priority columns",
      description:
        "Low-ranked columns step aside on a narrow container, with a button that brings them back. Spanning group headings narrow to the columns still shown.",
      markup: tableMarkup({
        ...P4_TABLE,
        attrs: {
          ...P4_TABLE.attrs,
          responsive: "priority",
          "column-priority": "1 1 1 2 2 2 2 1 2 2 2 2 2",
        },
      }),
    },
    {
      id: "sticky",
      title: "Sticky header and first column",
      description:
        '`sticky-column` keeps the row labels in view while a wide table scrolls sideways; `sticky-header` with `max-height` keeps the header in view while it scrolls down. Press "Play scroll" to watch both.',
      window: { width: 480, height: 460, scroll: true },
      markup: tableMarkup({
        ...P4_TABLE,
        attrs: {
          ...P4_TABLE.attrs,
          responsive: "scroll",
          "sticky-column": "true",
          "sticky-header": "true",
          "max-height": "170",
        },
      }),
    },
    {
      id: "described",
      title: "A described table",
      description:
        "`description` is read by screen readers (aria-describedby) and search engines, and is not shown; the caption is a real `<figcaption>`.",
      markup: tableMarkup({
        ...SIMPLE_TABLE,
        attrs: {
          ...SIMPLE_TABLE.attrs,
          description:
            "Mean and maximum snowfall per site; numbers are right-aligned automatically.",
          "row-dividers": "strong",
        },
      }),
    },
    ...(["outline", "minimal", "quiet"] as const).map((variant) => ({
      id: `variant-${variant}`,
      title: `Variant: ${variant}`,
      markup: tableMarkup({
        ...P4_TABLE,
        attrs: { ...P4_TABLE.attrs, variant },
      }),
    })),
    ...(["academic", "matrix", "contrast"] as const).map((variant) => ({
      id: `variant-${variant}`,
      title: `Variant: ${variant}`,
      markup: tableMarkup({
        ...SIMPLE_TABLE,
        attrs: { ...SIMPLE_TABLE.attrs, variant },
      }),
    })),
  ],
};

/** Table parts are documented and edited on the Table page. */
function tablePartDocs(
  name: string,
  title: string,
  summary: string,
): ComponentDocDescriptor {
  return {
    name,
    title,
    category: "Layout & content",
    contextOf: "table",
    summary,
    related: ["table"],
    presets: [],
    quickStart: tableDocs.quickStart,
    examples: [],
  };
}

export const tableHeadDocs = tablePartDocs(
  "table-head",
  "Table head",
  "The `<thead>` section of a composed table: header rows.",
);
export const tableBodyDocs = tablePartDocs(
  "table-body",
  "Table body",
  "The `<tbody>` section of a composed table - required, at least once.",
);
export const tableFootDocs = tablePartDocs(
  "table-foot",
  "Table foot",
  "The `<tfoot>` section of a composed table: totals and notes.",
);
export const tableRowDocs = tablePartDocs(
  "table-row",
  "Table row",
  "One `<tr>` of a composed table section.",
);
export const tableCellDocs = tablePartDocs(
  "table-cell",
  "Table cell",
  "One `<td>` (or `<th>` with `header`) - inline content, spans, alignment and colors.",
);
