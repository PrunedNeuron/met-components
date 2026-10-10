import type { TableCellProps } from "../components/table/Table";
import { defineComponentContract } from "./componentContract";

/**
 * `<met table-cell>` - one table cell (`<td>`, or `<th>` with `header`).
 * Authoring syntax only (compiled to a native cell). Its body is inline
 * ("phrasing") content - text, formatting, links, `$LaTeX$` and
 * `<met math>` - never paragraphs, lists, figures or nested tables.
 *
 * Every attribute is validated server-side; an invalid value is dropped
 * (with a developer comment in the output), never passed through.
 * `align` becomes DokuWiki's own `leftalign`/`centeralign`/`rightalign`
 * class, so an explicit cell alignment keeps beating the table's
 * `column-align` exactly as it does for a legacy table.
 */
export const tableCellContract = defineComponentContract<TableCellProps>()({
  name: "table-cell",
  tag: "met-table-cell",
  dokuwiki: {
    content: "phrasing",
    paragraph: "block",
    allowedParents: ["table-row"],
    partOf: "table",
    onInvalid: "suppress",
  },
  props: {
    header: {
      attribute: "header",
      kind: "boolean",
      default: false,
      configurableDefault: false,
      inheritable: false,
      security: "none",
      description:
        "Render a header cell (`<th>`) instead of a data cell (`<td>`).",
    },
    colspan: {
      attribute: "colspan",
      kind: "number",
      min: 1,
      max: 1000,
      default: 1,
      configurableDefault: false,
      inheritable: false,
      security: "none",
      description:
        "Number of columns the cell spans. A positive integer (1-1000); anything else is ignored.",
    },
    rowspan: {
      attribute: "rowspan",
      kind: "number",
      min: 1,
      max: 65534,
      default: 1,
      configurableDefault: false,
      inheritable: false,
      security: "none",
      description:
        "Number of rows the cell spans. A positive integer; anything else is ignored.",
    },
    scope: {
      attribute: "scope",
      kind: "enum",
      values: ["row", "col", "rowgroup", "colgroup"],
      configurableDefault: false,
      inheritable: false,
      security: "none",
      description:
        "Which cells this header labels (`col`/`colgroup` for a column header, `row`/`rowgroup` for a row header). Only valid together with `header`; ignored on a data cell.",
    },
    align: {
      attribute: "align",
      kind: "enum",
      values: ["left", "center", "right"],
      configurableDefault: false,
      inheritable: false,
      security: "none",
      description:
        "Horizontal text alignment. Wins over the table's `column-align`.",
    },
    valign: {
      attribute: "valign",
      kind: "enum",
      values: ["top", "middle", "bottom"],
      configurableDefault: false,
      inheritable: false,
      security: "none",
      description: "Vertical alignment of the cell's content.",
    },
    width: {
      attribute: "width",
      kind: "string",
      configurableDefault: false,
      inheritable: false,
      security: "plain-text",
      description:
        "Cell width: a number (px) or a CSS length such as `8rem` or `20%`. Wins over the table's `column-widths`.",
    },
    nowrap: {
      attribute: "nowrap",
      kind: "boolean",
      default: false,
      configurableDefault: false,
      inheritable: false,
      security: "none",
      description: "Prevent the cell's text from wrapping.",
    },
    background: {
      attribute: "background",
      kind: "string",
      configurableDefault: false,
      inheritable: false,
      security: "plain-text",
      description:
        "Cell background color (hex, `rgb()`/`hsl()`-style function, or a color name). Invalid values are ignored.",
    },
    textColor: {
      attribute: "text-color",
      kind: "string",
      configurableDefault: false,
      inheritable: false,
      security: "plain-text",
      description:
        "Cell text color (hex, `rgb()`/`hsl()`-style function, or a color name). Invalid values are ignored.",
    },
  },
});
