/**
 * The r2wc attribute-type schema for <met-math>/<wiki-math> - the single
 * source of truth passed to defineElementWithAliases() in Math.element.ts
 * AND consumed (read-only, no side effects) by the docs layer's
 * componentSchemas.ts to render generated HTML/JSX code samples. Split out
 * of Math.element.ts, which has import-time side effects (customElements.
 * define, eager CSS, a conditional KaTeX import) that docs pages must not
 * pay for just to read this object. Unlike Figure/FigureGrid, Math has no
 * shared frame props to spread in.
 */
export const MATH_PROP_SCHEMA = {
  tex: "string",
  display: "boolean",
} as const;
