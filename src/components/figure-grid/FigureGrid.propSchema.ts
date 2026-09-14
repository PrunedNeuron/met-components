import { FRAME_PROP_SCHEMA } from "../../shared/frameProps";

/**
 * The r2wc attribute-type schema for <met-figure-grid>/<wiki-figure-grid> -
 * the single source of truth passed to defineElementWithAliases() in
 * FigureGrid.element.ts AND consumed (read-only, no side effects) by the
 * docs layer's componentSchemas.ts to render generated HTML/JSX code
 * samples. Split out of FigureGrid.element.ts, which has import-time side
 * effects (customElements.define, eager CSS) that docs pages must not pay
 * for just to read this object.
 */
export const FIGURE_GRID_PROP_SCHEMA = {
  images: "json",
  title: "string",
  caption: "string",
  width: "number",
  columns: "number",
  layout: "string",
  rowHeight: "number",
  gap: "number",
  ...FRAME_PROP_SCHEMA,
} as const;
