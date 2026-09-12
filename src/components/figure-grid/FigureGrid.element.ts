import baseStyles from "../../shared/figure-base.css?inline";
import { defineElementWithAliases } from "../../shared/r2wcWithStyles";
import { getSheet } from "../../shared/stylesheets";
import { FigureGrid } from "./FigureGrid";
import styles from "./FigureGrid.css?inline";
import { FIGURE_GRID_PROP_SCHEMA } from "./FigureGrid.propSchema";

const sheets = [
  getSheet("figure-base", baseStyles),
  getSheet("figure-grid", styles),
];

// "met-figure-grid" is canonical; "wiki-figure-grid" is a permanent
// alias. The props schema itself lives in FigureGrid.propSchema.ts (a
// plain, side-effect-free object literal) so the docs layer can import
// the same single source of truth without pulling in this module's own
// customElements.define()/eager-CSS side effects.
defineElementWithAliases(
  ["met-figure-grid", "wiki-figure-grid"],
  FigureGrid,
  {
    props: FIGURE_GRID_PROP_SCHEMA,
    shadow: "open",
  },
  sheets,
);
