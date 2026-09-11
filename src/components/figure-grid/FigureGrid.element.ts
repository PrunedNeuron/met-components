import baseStyles from "../../shared/figure-base.css?inline";
import { FRAME_PROP_SCHEMA } from "../../shared/frameProps";
import { defineElementWithAliases } from "../../shared/r2wcWithStyles";
import { getSheet } from "../../shared/stylesheets";
import { FigureGrid } from "./FigureGrid";
import styles from "./FigureGrid.css?inline";

const sheets = [
  getSheet("figure-base", baseStyles),
  getSheet("figure-grid", styles),
];

// "met-figure-grid" is canonical; "wiki-figure-grid" is a permanent
// alias. FRAME_PROP_SCHEMA spreads in the shared props from
// shared/frameProps.ts - only FigureGrid's own distinct props are listed
// directly.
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
