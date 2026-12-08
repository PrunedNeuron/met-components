import type { SchemaProps } from "../../contracts/structuredData.shared";
export type TableProps = SchemaProps & {
  /** Stable native HTML id (a link target). */
  id?: string;
  /**
   * Visual preset. Explicit styling props still override it. `grid` is an
   * alias of `matrix`, `bands` of `modern` with `striped` on.
   */
  variant?:
    | "modern"
    | "academic"
    | "matrix"
    | "contrast"
    | "outline"
    | "minimal"
    | "quiet"
    | "grid"
    | "bands";
  /** `"full"` (default), `"fit"` (shrink to content), or a CSS length (a bare number is px). */
  width?: string;
  /** Exact pixel `max-width`. */
  maxWidth?: number;
  /** Cell padding preset. */
  density?: "compact" | "normal" | "comfortable";
  /** Caption text (rich text: links, formatting, LaTeX). */
  caption?: string;
  /** Optional bold label rendered before the caption. */
  title?: string;
  /** Caption above or below the table. */
  captionPosition?: "top" | "bottom";
  /** Caption text alignment. */
  captionAlign?: "left" | "center" | "right" | "justify";
  /** CSS `text-wrap` of the caption. */
  captionTextWrap?: "wrap" | "balance" | "pretty" | "stable" | "nowrap";
  /** Horizontal placement of a table narrower than its container. */
  align?: "left" | "center" | "right";
  /** Alternating row backgrounds. */
  striped?: boolean;
  /** Vertical separators: none, between column groups, or every column. */
  columnLines?: "none" | "groups" | "all";
  /** Typeface family (math keeps its own font). */
  fontFamily?: "sans" | "serif" | "mono" | "inherit";
  /** Any CSS color. */
  borderColor?: string;
  /** Border width in px. */
  borderWidth?: number;
  /** Corner radius in px. */
  radius?: number;
  /** Box-shadow elevation preset. */
  shadow?: "none" | "soft" | "medium" | "strong";
  /** Any CSS color. */
  background?: string;
  /** Any CSS color. */
  headerBackground?: string;
  /** Any CSS color. */
  textColor?: string;
  /** Space-separated hover effects: `row`, `cell`. */
  hoverEffect?: string;
  /** Entrance animation played once on scroll into view. */
  loadAnimation?: "none" | "fade" | "fade-up" | "fade-scale" | "zoom-in";
  /** Space-separated CSS lengths, one per column (bare numbers are px; `-` or `auto` leaves a column unsized). */
  columnWidths?: string;
  /** Space-separated per-column text alignment: `left`, `center`, `right` (`-` skips a column). */
  columnAlign?: string;
  /** Right-aligns columns whose every value is a number (on unless `false`). */
  numericAlign?: boolean;
  /** Narrow-screen behavior: `scroll`, `stack`, `cards`, `priority` or `auto`. */
  responsive?: "scroll" | "stack" | "cards" | "priority" | "auto";
  /** Container width below which `stack`/`cards`/`priority` apply: `sm` 30rem, `md` 40rem, `lg` 48rem. */
  stackBelow?: "sm" | "md" | "lg";
  /** Space-separated column ranks for `responsive="priority"`; `1` is always shown. */
  columnPriority?: string;
  /** Keeps the header rows visible while the table scrolls vertically (with `max-height`). */
  stickyHeader?: boolean;
  /** Keeps the first (label) column visible while the table scrolls sideways. */
  stickyColumn?: boolean;
  /** Maximum height of the scroll region (a CSS length); the table scrolls vertically beyond it. */
  maxHeight?: string;
  /** Rules between body rows: `none`, `subtle` or `strong`. */
  rowDividers?: "none" | "subtle" | "strong";
  /** A longer, visually hidden description for assistive technology, linked with `aria-describedby`. */
  description?: string;
  /** Accessible name of the scroll region when there is no caption. */
  scrollLabel?: string;
  /** Space between the frame and the content: `none`, `sm`, `md`, `lg` or a CSS length. */
  padding?: string;
};

// `<met-table>` has deliberately no React component and no Shadow DOM, for
// the same reason as `<met-project>`/`<met-tab>` (see
// `custom-elements/defineMetLightElement.ts`): the authored table - real
// `<table>` markup from DokuWiki syntax, with links, formatting and math in
// its cells - must stay part of the rendered tree. Its appearance is
// `dokuwiki-plugin/metcomponents/inc/table.css`; behavior lives in
// `Table.element.ts`.

/**
 * Props of `<met table-cell>`. The composed table parts (`table-head`,
 * `table-body`, `table-foot`, `table-row`, `table-cell`) are authoring
 * syntax only: the DokuWiki plugin compiles them to native
 * `thead`/`tbody`/`tfoot`/`tr`/`th`/`td` on the server, so they have no
 * React component or custom element. The section and row parts take no
 * props.
 */
export type TableCellProps = {
  /** Render a header cell (`<th>`) instead of a data cell (`<td>`). */
  header?: boolean;
  /** Number of columns the cell spans (positive integer). */
  colspan?: number;
  /** Number of rows the cell spans (positive integer). */
  rowspan?: number;
  /** Which cells a header cell labels. Only valid together with `header`. */
  scope?: "row" | "col" | "rowgroup" | "colgroup";
  /** Horizontal text alignment. */
  align?: "left" | "center" | "right";
  /** Vertical alignment. */
  valign?: "top" | "middle" | "bottom";
  /** Cell width: a number (px) or a CSS length such as `8rem` or `20%`. */
  width?: string;
  /** Prevent the cell's text from wrapping. */
  nowrap?: boolean;
  /** Cell background color (any CSS color). */
  background?: string;
  /** Cell text color (any CSS color). */
  textColor?: string;
};

export type TablePartProps = Record<string, never>;
