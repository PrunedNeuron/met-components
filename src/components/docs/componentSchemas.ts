import { FIGURE_PROP_SCHEMA } from "../figure/Figure.propSchema";
import { FIGURE_GRID_PROP_SCHEMA } from "../figure-grid/FigureGrid.propSchema";
import { MATH_PROP_SCHEMA } from "../math/Math.propSchema";

export type PropType =
  | "string"
  | "number"
  | "number-or-auto"
  | "boolean"
  | "json";
export type PropSchema = Record<string, PropType>;

export type ComponentSchemaEntry = {
  /** The React component's export name, exactly as imported in every .mdx file today. */
  reactComponentName: string;
  /** prop name (camelCase) -> attribute-coercion type. */
  propSchema: PropSchema;
};

/**
 * Wiki-markup tag name (as written after `<met `/`<wc `, e.g.
 * "figure-grid") -> everything the docs-only wiki-markup-to-HTML/JSX
 * converter (wikiMarkupConvert.ts) needs. Deliberately imports only the
 * plain *.propSchema.ts leaf modules (see Figure.propSchema.ts's own
 * comment) - never the *.element.ts files themselves, which have
 * customElements.define()/CSS side effects that must stay lazy (see
 * registerPlaygroundElement.ts).
 */
export const COMPONENT_SCHEMAS: Record<string, ComponentSchemaEntry> = {
  figure: {
    reactComponentName: "Figure",
    propSchema: FIGURE_PROP_SCHEMA,
  },
  "figure-grid": {
    reactComponentName: "FigureGrid",
    propSchema: FIGURE_GRID_PROP_SCHEMA,
  },
  math: {
    reactComponentName: "Math",
    propSchema: MATH_PROP_SCHEMA,
  },
};
