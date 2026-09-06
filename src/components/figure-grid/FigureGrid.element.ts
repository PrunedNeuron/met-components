import baseStyles from "../../shared/figure-base.css?inline";
import { FRAME_PROP_SCHEMA } from "../../shared/frameProps";
import { defineElementWithAliases } from "../../shared/r2wcWithStyles";
import { getSheet } from "../../shared/stylesheets";
import { FigureGrid } from "./FigureGrid";
import styles from "./FigureGrid.css?inline";

// See Figure.element.ts for the full rationale - one parsed
// CSSStyleSheet per unique CSS string, shared across every
// <met-figure-grid> instance's shadow root via adoptedStyleSheets.
const sheets = [
  getSheet("figure-base", baseStyles),
  getSheet("figure-grid", styles),
];

// "met-figure-grid" is canonical; "wiki-figure-grid" is a permanent
// alias - see Figure.element.ts's own comment for the full rationale.
//
// ...FRAME_PROP_SCHEMA spreads in the same ~18 shared props as
// Figure.element.ts, from the same single source of truth
// (shared/frameProps.ts) - previously an independently maintained,
// separately drifting copy of the identical list lived here too. Only
// FigureGrid's own genuinely distinct props are listed directly.
defineElementWithAliases(
  ["met-figure-grid", "wiki-figure-grid"],
  FigureGrid,
  {
    props: {
      images: "json",
      title: "string",
      caption: "string",
      width: "number",
      columns: "number",
      layout: "string",
      rowHeight: "number",
      ...FRAME_PROP_SCHEMA,
    },
    shadow: "open",
  },
  sheets,
);
