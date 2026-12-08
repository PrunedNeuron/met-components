import type { TableProps } from "../components/table/Table";
import { defineComponentContract } from "./componentContract";
import { schemaProps } from "./structuredData.shared";

/**
 * `<met-table>` - a responsive, styled wrapper around one real HTML table.
 *
 * Two authoring forms, both compiled to the same native
 * `<div class="table"><table>` consumed by the `<met-table>` element:
 *
 * 1. Composed (recommended): nested `<met table-head>`/`<met table-body>`/
 *    `<met table-foot>` > `<met table-row>` > `<met table-cell>` (see the
 *    `table-*.contract.ts` files). Compiled server-side, valid without
 *    JavaScript.
 * 2. Legacy: `content: "flow"` / `paragraph: "stack"` - identical to
 *    `tab.contract.ts`; ordinary DokuWiki table syntax (`^ header ^`,
 *    `| cell |`, `^^` for colspan, `:::` for rowspan), which already
 *    compiles to semantic `<table>`/`<th>`/`<td>` and admits links,
 *    formatting, `<met math>` and `$..$` LaTeX in cells.
 *
 * The two cannot be mixed in one table: the composed form is selected
 * when the first child is a table part (`composedWhenFirstChild`).
 *
 * Every styling prop is optional and only overrides what the `variant`
 * preset resolves to. Nothing here is `configurableDefault`: the table is
 * a light element with no runtime-config injection.
 */
export const tableContract = defineComponentContract<TableProps>()({
  name: "table",
  tag: "met-table",
  dokuwiki: {
    content: "flow",
    paragraph: "stack",
    // Second authoring form (recommended): explicit nested parts
    // (`table-head`/`table-body`/`table-foot` > `table-row` >
    // `table-cell`), chosen when the first child is a table part and
    // compiled to native table HTML on the server. In that form only
    // sections are allowed directly inside, and a body is required.
    composedWhenFirstChild: [
      "table-head",
      "table-body",
      "table-foot",
      "table-row",
      "table-cell",
    ],
    allowedChildren: ["table-head", "table-body", "table-foot"],
    requiredChildren: ["table-body"],
    // An illegal composed table (e.g. inside a figure-grid) is discarded
    // whole, since its parts are only valid inside a table.
    onInvalid: "suppress",
  },
  props: {
    ...schemaProps("the table"),
    id: {
      attribute: "id",
      kind: "string",
      configurableDefault: false,
      inheritable: false,
      security: "plain-text",
      description:
        "Stable native HTML id: a link target (`#id`) and the table's identity in the page's structured data.",
    },
    variant: {
      attribute: "variant",
      kind: "enum",
      values: [
        "modern",
        "academic",
        "matrix",
        "contrast",
        "outline",
        "minimal",
        "quiet",
        "grid",
        "bands",
      ],
      default: "modern",
      configurableDefault: false,
      inheritable: false,
      security: "none",
      description:
        '`"modern"` (default): a rounded, elevated panel with the caption inside it, subtly tinted group headers and fine separators between column groups. `"academic"`: journal-style horizontal rules on open paper, serif by default, no shadow. `"matrix"`: a joined grid across both header tiers with banded group headings and a neutral first column (column lines `all` by default). `"contrast"`: a dark ink header plane with lighter group panels (column lines `groups` by default). `"outline"`: a flat hairline frame with no elevation - the table counterpart of the figure `outline` variant. `"minimal"`: no frame at all, only fine row rules on the page surface. `"quiet"`: a framed panel whose header sits on the body surface in small, muted type. `"grid"` is an alias of `matrix`; `"bands"` is an alias of `modern` with `striped` on (`striped="false"` turns it off). Stripes, column lines, font, density, radius, caption and colors are independent of the variant, and explicit props override the preset.',
    },
    width: {
      attribute: "width",
      kind: "string",
      default: "fit",
      configurableDefault: false,
      inheritable: false,
      security: "plain-text",
      description:
        '`"fit"` (default) shrinks the frame to the table\'s content; `"full"` fills the container; or a CSS length such as `600px`, `80%` (a bare number is px). Never exceeds the container: a wider table scrolls inside it. An unusable value falls back to `fit`.',
    },
    maxWidth: {
      attribute: "max-width",
      kind: "number",
      min: 1,
      configurableDefault: false,
      inheritable: false,
      security: "none",
      description: "Exact pixel `max-width`.",
    },
    density: {
      attribute: "density",
      kind: "enum",
      values: ["compact", "normal", "comfortable"],
      default: "normal",
      configurableDefault: false,
      inheritable: false,
      security: "none",
      description: "Cell padding and font-size preset.",
    },
    caption: {
      attribute: "caption",
      kind: "string",
      configurableDefault: false,
      inheritable: false,
      security: "rich-text",
      description:
        "Caption text. Rich text: links, basic formatting and LaTeX (`$..$`). Always exactly as wide as the table frame.",
    },
    title: {
      attribute: "title",
      kind: "string",
      configurableDefault: false,
      inheritable: false,
      security: "rich-text",
      description:
        'Optional label rendered in bold before the caption, e.g. "Table 1".',
    },
    captionPosition: {
      attribute: "caption-position",
      kind: "enum",
      values: ["top", "bottom"],
      default: "bottom",
      configurableDefault: false,
      inheritable: false,
      security: "none",
      description: "Whether the caption renders above or below the table.",
    },
    captionAlign: {
      attribute: "caption-align",
      kind: "enum",
      values: ["left", "center", "right", "justify"],
      default: "left",
      configurableDefault: false,
      inheritable: false,
      security: "none",
      description: "Text alignment of the caption.",
    },
    captionTextWrap: {
      attribute: "caption-text-wrap",
      kind: "enum",
      values: ["wrap", "balance", "pretty", "stable", "nowrap"],
      default: "pretty",
      configurableDefault: false,
      inheritable: false,
      security: "none",
      description:
        'CSS `text-wrap` of the caption. `"pretty"` (default) avoids a lone last word, the same default as figure captions.',
    },
    align: {
      attribute: "align",
      kind: "enum",
      values: ["left", "center", "right"],
      default: "center",
      configurableDefault: false,
      inheritable: false,
      security: "none",
      description:
        "Horizontal placement of a table narrower than its container: centered by default.",
    },
    striped: {
      attribute: "striped",
      kind: "boolean",
      default: false,
      configurableDefault: false,
      inheritable: false,
      security: "none",
      description:
        'Alternating row backgrounds on any variant. `variant="bands"` is striped by default (`striped="false"` turns it off).',
    },
    columnLines: {
      attribute: "column-lines",
      kind: "enum",
      values: ["none", "groups", "all"],
      configurableDefault: false,
      inheritable: false,
      security: "none",
      description:
        'Vertical separators on any variant, across both header tiers: `"none"`, `"groups"` (only between column groups and after the first column) or `"all"`. Defaults to the variant\'s own (`modern` and `contrast`: `groups`, `matrix`: `all`, `academic`: `none`); an explicit value always wins.',
    },
    fontFamily: {
      attribute: "font-family",
      kind: "enum",
      values: ["sans", "serif", "mono", "inherit"],
      configurableDefault: false,
      inheritable: false,
      security: "none",
      description:
        'Typeface for the table and caption, independent of the variant: `"sans"`, `"serif"`, `"mono"`, or `"inherit"` (the surrounding page font). Defaults to the variant\'s own (`academic`: serif, others sans). Math keeps its own math font.',
    },
    borderColor: {
      attribute: "border-color",
      kind: "string",
      configurableDefault: false,
      inheritable: false,
      security: "plain-text",
      description: "Any CSS color. Invalid values are ignored.",
    },
    borderWidth: {
      attribute: "border-width",
      kind: "number",
      min: 0,
      configurableDefault: false,
      inheritable: false,
      security: "none",
      description: "Border and rule width in px.",
    },
    radius: {
      attribute: "radius",
      kind: "number",
      min: 0,
      configurableDefault: false,
      inheritable: false,
      security: "none",
      description: "Frame corner radius in px.",
    },
    shadow: {
      attribute: "shadow",
      kind: "enum",
      values: ["none", "soft", "medium", "strong"],
      aliases: { subtle: "soft" },
      configurableDefault: false,
      inheritable: false,
      security: "none",
      description: "Frame box-shadow elevation preset.",
    },
    background: {
      attribute: "background",
      kind: "string",
      configurableDefault: false,
      inheritable: false,
      security: "plain-text",
      description:
        "Body background. Any CSS color; invalid values are ignored.",
    },
    headerBackground: {
      attribute: "header-background",
      kind: "string",
      configurableDefault: false,
      inheritable: false,
      security: "plain-text",
      description:
        "Header cell background. Any CSS color; invalid values are ignored.",
    },
    textColor: {
      attribute: "text-color",
      kind: "string",
      configurableDefault: false,
      inheritable: false,
      security: "plain-text",
      description:
        "Cell text color. Any CSS color; invalid values are ignored.",
    },
    hoverEffect: {
      attribute: "hover-effect",
      kind: "string",
      configurableDefault: false,
      inheritable: false,
      security: "plain-text",
      description:
        "Space-separated hover effects: `row` highlights the hovered row, `cell` the hovered cell.",
    },
    loadAnimation: {
      attribute: "load-animation",
      kind: "enum",
      values: ["none", "fade", "fade-up", "fade-scale", "zoom-in"],
      default: "none",
      configurableDefault: false,
      inheritable: false,
      security: "none",
      description:
        "Entrance animation played once on scroll into view. Skipped under `prefers-reduced-motion`.",
    },
    columnWidths: {
      attribute: "column-widths",
      kind: "string",
      configurableDefault: false,
      inheritable: false,
      security: "plain-text",
      description:
        'Space-separated column widths, e.g. `"12rem 80 auto"` (bare numbers are px; `-` or `auto` leaves a column unsized). Applied through a generated `<colgroup>`.',
    },
    columnAlign: {
      attribute: "column-align",
      kind: "string",
      configurableDefault: false,
      inheritable: false,
      security: "plain-text",
      description:
        'Space-separated per-column text alignment, e.g. `"left right right"` (`-` skips a column). Cells with their own DokuWiki alignment (`  text  `) keep it.',
    },
    numericAlign: {
      attribute: "numeric-align",
      kind: "boolean",
      default: true,
      configurableDefault: false,
      inheritable: false,
      security: "none",
      description:
        'Right-aligns every column whose body values are all numbers (placeholders such as `-` or `n/a` are ignored), so digits line up by place value. `column-align` and DokuWiki cell alignment always win; `numeric-align="false"` turns it off.',
    },
    responsive: {
      attribute: "responsive",
      kind: "enum",
      values: ["scroll", "stack", "cards", "priority", "auto"],
      default: "auto",
      configurableDefault: false,
      inheritable: false,
      security: "none",
      description:
        'How the table adapts to a narrow container (below `stack-below`). `"auto"` (default): `stack` for a simple one-tier table, `scroll` for a grouped one (multi-tier or spanning headers), where stacking would lose the column structure. `"scroll"`: the table keeps its columns and scrolls sideways, with edge fades. `"stack"`: every row becomes a block of label/value pairs, labels taken from the header. `"cards"`: like `stack`, each row on its own card. `"priority"`: low-priority columns (`column-priority`) are hidden, with a button to show them.',
    },
    stackBelow: {
      attribute: "stack-below",
      kind: "enum",
      values: ["sm", "md", "lg"],
      default: "md",
      configurableDefault: false,
      inheritable: false,
      security: "none",
      description:
        "The table's own width below which `responsive` applies: `sm` 30rem, `md` 40rem (default), `lg` 48rem. Measured on the table's container, so a table in a narrow column adapts even on a wide screen.",
    },
    columnPriority: {
      attribute: "column-priority",
      kind: "string",
      configurableDefault: false,
      inheritable: false,
      security: "plain-text",
      description:
        'Space-separated column ranks for `responsive="priority"`, e.g. `"1 1 2 3 3"`: `1` is always shown, higher ranks hide on a narrow container. Without it, the first three columns stay.',
    },
    stickyHeader: {
      attribute: "sticky-header",
      kind: "boolean",
      default: false,
      configurableDefault: false,
      inheritable: false,
      security: "none",
      description:
        "Keeps the header rows in view while the table scrolls vertically; use with `max-height` (defaults to 70% of the viewport height).",
    },
    stickyColumn: {
      attribute: "sticky-column",
      kind: "boolean",
      default: true,
      configurableDefault: false,
      inheritable: false,
      security: "none",
      description:
        'Keeps the first column (usually the row labels) in view while a wide table scrolls sideways - on by default, since it is what makes a wide table readable on a phone; `sticky-column="false"` turns it off.',
    },
    maxHeight: {
      attribute: "max-height",
      kind: "string",
      configurableDefault: false,
      inheritable: false,
      security: "plain-text",
      description:
        "Maximum height of the table's scroll region, a CSS length (a bare number is px); taller tables scroll vertically inside it.",
    },
    rowDividers: {
      attribute: "row-dividers",
      kind: "enum",
      values: ["none", "subtle", "strong"],
      configurableDefault: false,
      inheritable: false,
      security: "none",
      description:
        'Rules between body rows, independent of the variant: `"none"`, `"subtle"` (the default look) or `"strong"`.',
    },
    padding: {
      attribute: "padding",
      kind: "string",
      presets: ["none", "sm", "md", "lg"],
      configurableDefault: false,
      inheritable: false,
      security: "plain-text",
      description:
        'Space between the frame and the content - the first and last columns, the caption and the column toggle: `"none"`, `"sm"` (10px), `"md"` (16px) or `"lg"` (24px), or any CSS length (a bare number is px). Defaults to about 16px (less for `variant="minimal"`, which has no frame).',
    },
    description: {
      attribute: "description",
      kind: "string",
      configurableDefault: false,
      inheritable: false,
      security: "plain-text",
      description:
        "A longer plain-text description of the table (what it shows, how to read it). Visually hidden, linked with `aria-describedby` and part of the page text search engines read.",
    },
    scrollLabel: {
      attribute: "scroll-label",
      kind: "string",
      configurableDefault: false,
      inheritable: false,
      security: "plain-text",
      description:
        'Accessible name of the horizontally scrolling region when the table has no caption (default `"Scrollable table"`); set it on non-English pages.',
    },
  },
  cssProperties: [
    {
      name: "--met-table-inset",
      description:
        "Overrides the `padding` prop: the space between the frame and the content (any CSS length).",
    },
    {
      name: "--met-table-max-height",
      description: "Overrides the `max-height` prop (any CSS length).",
    },
    {
      name: "--met-table-sticky-background",
      description:
        "Background behind sticky header and column cells (defaults to the table surface).",
    },
    {
      name: "--met-table-width",
      description: "Overrides the `width` prop (any CSS length).",
    },
    {
      name: "--met-table-max-width",
      description: "Overrides the `max-width` prop (any CSS length).",
    },
    {
      name: "--met-table-border-color",
      description: "Overrides the `border-color` prop and variant default.",
    },
    {
      name: "--met-table-border-width",
      description:
        "Overrides the `border-width` prop and variant default (for `academic`, the weight of its outer and header rules).",
    },
    {
      name: "--met-table-radius",
      description:
        "Overrides the `radius` prop and variant default (`0` is valid).",
    },
    {
      name: "--met-table-shadow",
      description:
        "Overrides the `shadow` prop and variant default (any box-shadow).",
    },
    {
      name: "--met-table-background",
      description: "Overrides the `background` prop and variant default.",
    },
    {
      name: "--met-table-header-background",
      description:
        "Overrides the `header-background` prop and variant default (also the surface group tints are mixed into).",
    },
    {
      name: "--met-table-text-color",
      description: "Overrides the `text-color` prop.",
      default: "var(--met-color-text)",
    },
    {
      name: "--met-table-header-text-color",
      description: "Header text color (top header tier).",
    },
    {
      name: "--met-table-subheader-text-color",
      description: "Text color of the second and lower header tiers.",
    },
    {
      name: "--met-table-group-a-surface",
      description:
        "Base surface of the odd column-group headers (any CSS color, `transparent` removes it). A cell's own `background` always wins.",
    },
    {
      name: "--met-table-group-b-surface",
      description:
        "Base surface of the even column-group headers (any CSS color, `transparent` removes it). A cell's own `background` always wins.",
    },
    {
      name: "--met-table-stripe-background",
      description:
        "Background of striped rows (`--met-table-stripe` is the older name).",
    },
    {
      name: "--met-table-hover-background",
      description: "Background of a hovered row or cell (`hover-effect`).",
    },
    {
      name: "--met-table-hover-duration",
      description: "Hover transition duration.",
      default: "var(--met-duration-fast)",
    },
    {
      name: "--met-table-easing",
      description: "Hover transition easing.",
      default: "var(--met-easing-standard)",
    },
    {
      name: "--met-table-row-rule-color",
      description: "Color of the rules between body rows.",
    },
    {
      name: "--met-table-header-rule-color",
      description: "Color of the rule under the header.",
    },
    {
      name: "--met-table-column-rule-color",
      description: "Color of the column lines (`column-lines`).",
    },
    {
      name: "--met-table-font-family",
      description: "Overrides the `font-family` prop and variant default.",
    },
    {
      name: "--met-table-font-size",
      description: "Table font size.",
      default: "clamp(13px, 1.9cqi, 14px)",
    },
    {
      name: "--met-table-cell-pad-x",
      description: "Horizontal cell padding.",
      default: "clamp(5px, 0.71cqi, 7px)",
    },
    {
      name: "--met-table-cell-pad-y",
      description: "Vertical cell padding (set by `density`).",
    },
    {
      name: "--met-table-label-column-width",
      description: "Width of the first (row-label) column.",
      default: "clamp(140px, 20cqi, 180px)",
    },
    {
      name: "--met-table-cell-white-space",
      description:
        "Cell wrapping; `normal` lets prose cells wrap instead of scrolling.",
      default: "nowrap",
    },
    {
      name: "--met-table-caption-text-color",
      description: "Caption text color.",
      default: "var(--met-color-text)",
    },
    {
      name: "--met-table-caption-color",
      description: "Older name of `--met-table-caption-text-color`.",
    },
    {
      name: "--met-table-caption-background",
      description: "Caption surface.",
    },
    {
      name: "--met-table-caption-size",
      description: "Caption font size.",
      default: "13px",
    },
    {
      name: "--met-table-caption-align",
      description: "Overrides the `caption-align` prop.",
    },
  ],
});
