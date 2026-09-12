import baseStyles from "../../shared/figure-base.css?inline";
import { defineElementWithAliases } from "../../shared/r2wcWithStyles";
import { getSheet } from "../../shared/stylesheets";
import { Figure } from "./Figure";
import styles from "./Figure.css?inline";
import { FIGURE_PROP_SCHEMA } from "./Figure.propSchema";

// One parsed CSSStyleSheet per unique CSS string, shared across every
// <met-figure> shadow root - see shared/stylesheets.ts.
const sheets = [
  getSheet("figure-base", baseStyles),
  getSheet("figure", styles),
];

// "met-figure" is canonical; "wiki-figure" is a permanent alias for
// already-published pages using the old name.
//
// The props schema itself lives in Figure.propSchema.ts (a plain,
// side-effect-free object literal) so the docs layer can import the same
// single source of truth without pulling in this module's own
// customElements.define()/eager-CSS side effects.
defineElementWithAliases(
  ["met-figure", "wiki-figure"],
  Figure,
  {
    props: FIGURE_PROP_SCHEMA,
    shadow: "open",
  },
  sheets,
);
