import { figureContract } from "../../contracts/figure.contract";
import { defineMetElement } from "../../custom-elements/defineMetElement";
import baseStyles from "../../shared/figure-base.css?inline";
import { getSheet } from "../../shared/stylesheets";
import { Figure } from "./Figure";
import styles from "./Figure.css?inline";

// One parsed CSSStyleSheet per unique CSS string, shared across every
// <met-figure> shadow root - see shared/stylesheets.ts.
const sheets = [
  getSheet("figure-base", baseStyles),
  getSheet("figure", styles),
];

// "met-figure" is canonical; "wiki-figure" (figureContract's alias) is a
// permanent alias for already-published pages using the old name.
//
// The contract itself lives in src/contracts/figure.contract.ts (a
// plain, side-effect-free object literal) so the docs layer can import
// the same single source of truth without pulling in this module's own
// customElements.define()/eager-CSS side effects.
defineMetElement(figureContract, Figure, sheets);
