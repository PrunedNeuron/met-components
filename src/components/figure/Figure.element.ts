import { figureContract } from "../../contracts/figure.contract";
import { defineMetElement } from "../../custom-elements/defineMetElement";
import badgeStyles from "../../shared/badge.css?inline";
import baseStyles from "../../shared/figure-base.css?inline";
import { getSheet } from "../../shared/stylesheets";
import { Figure, type FigureProps } from "./Figure";
import styles from "./Figure.css?inline";

// One parsed CSSStyleSheet per unique CSS string, shared across every
// <met-figure> shadow root - see shared/stylesheets.ts.
const sheets = [
  getSheet("figure-base", baseStyles),
  getSheet("badge", badgeStyles),
  getSheet("figure", styles),
];

// "met-figure" is canonical; "wiki-figure" (figureContract's alias) is a
// permanent alias for already-published pages using the old name.
//
// The contract itself lives in src/contracts/figure.contract.ts (a
// plain, side-effect-free object literal) so the docs layer can import
// the same single source of truth without pulling in this module's own
// customElements.define()/eager-CSS side effects.
// Explicit `<FigureProps>` type argument - Figure's own extra
// `runtimeDefaults` field (beyond the shared `container` every component
// gets - see Figure.tsx's own comment on why, and
// defineMetElement.ts's own comment on why that field is deliberately
// NOT part of its shared signature) otherwise makes TS's ordinary
// cross-parameter inference of `Props` unreliable here specifically.
// Pinning `Props` explicitly sidesteps inference altogether - both
// parameters are simply checked against the fixed type instead.
defineMetElement<FigureProps>(figureContract, Figure, sheets);
