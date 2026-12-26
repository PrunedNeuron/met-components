import { figureGridContract } from "../../contracts/figure-grid.contract";
import { defineMetElement } from "../../custom-elements/defineMetElement";
import badgeStyles from "../../shared/badge.css?inline";
import baseStyles from "../../shared/figure-base.css?inline";
import { getSheet } from "../../shared/stylesheets";
import { FigureGrid, type FigureGridProps } from "./FigureGrid";
import styles from "./FigureGrid.css?inline";

const sheets = [
  getSheet("figure-base", baseStyles),
  getSheet("badge", badgeStyles),
  getSheet("figure-grid", styles),
];

// "met-figure-grid" is canonical; "wiki-figure-grid"
// (figureGridContract's alias) is a permanent alias. The contract itself
// lives in src/contracts/figure-grid.contract.ts (a plain, side-effect-
// free object literal) so the docs layer can import the same single
// source of truth without pulling in this module's own
// customElements.define()/eager-CSS side effects.
// Props pinned explicitly, as in Figure.element.ts: the component also
// takes the adapter-injected `container` and `runtimeDefaults`, which are
// not part of its public contract.
defineMetElement<FigureGridProps>(figureGridContract, FigureGrid, sheets);
