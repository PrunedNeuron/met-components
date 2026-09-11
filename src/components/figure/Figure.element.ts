import baseStyles from "../../shared/figure-base.css?inline";
import { FRAME_PROP_SCHEMA } from "../../shared/frameProps";
import { defineElementWithAliases } from "../../shared/r2wcWithStyles";
import { getSheet } from "../../shared/stylesheets";
import { Figure } from "./Figure";
import styles from "./Figure.css?inline";

// One parsed CSSStyleSheet per unique CSS string, shared across every
// <met-figure> shadow root - see shared/stylesheets.ts.
const sheets = [
  getSheet("figure-base", baseStyles),
  getSheet("figure", styles),
];

// "met-figure" is canonical; "wiki-figure" is a permanent alias for
// already-published pages using the old name.
//
// FRAME_PROP_SCHEMA spreads in the props Figure and FigureGrid declare
// identically (shared/frameProps.ts) - only Figure's own distinct props
// are listed directly here.
defineElementWithAliases(
  ["met-figure", "wiki-figure"],
  Figure,
  {
    props: {
      src: "string",
      alt: "string",
      title: "string",
      caption: "string",
      width: "number",
      ratio: "string",
      href: "string",
      fullSrc: "string",
      srcset: "string",
      sizes: "string",
      fetchPriority: "string",
      source: "string",
      credit: "string",
      license: "string",
      lightboxCaption: "string",
      hideLightboxCaption: "boolean",
      showLightboxCaption: "boolean",
      fit: "string",
      position: "string",
      captionOverlay: "string",
      ...FRAME_PROP_SCHEMA,
    },
    shadow: "open",
  },
  sheets,
);
