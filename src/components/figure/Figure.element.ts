import baseStyles from "../../shared/figure-base.css?inline";
import { FRAME_PROP_SCHEMA } from "../../shared/frameProps";
import { defineElementWithAliases } from "../../shared/r2wcWithStyles";
import { getSheet } from "../../shared/stylesheets";
import { Figure } from "./Figure";
import styles from "./Figure.css?inline";

// One parsed CSSStyleSheet per unique CSS string, shared across every
// <met-figure> instance's shadow root via adoptedStyleSheets - see
// shared/stylesheets.ts and shared/r2wcWithStyles.ts. Replaces the
// previous per-instance <style> tag injection, where N instances meant
// the browser parsing the same CSS text N separate times.
const sheets = [
  getSheet("figure-base", baseStyles),
  getSheet("figure", styles),
];

// "met-figure" is the canonical tag (see PROJECT_PLAN.md §5 Phase 1).
// "wiki-figure" is kept registered as a permanent alias - not a
// deprecation window - so any already-published wiki page using the
// old name keeps working indefinitely. See
// shared/r2wcWithStyles.ts's defineElementWithAliases for why this
// needs a helper rather than a second customElements.define call.
//
// ...FRAME_PROP_SCHEMA spreads in the ~18 props Figure and FigureGrid
// declare identically (radius, shadow, hoverEffect, zoomPan, etc.) from
// ONE shared schema (shared/frameProps.ts) - previously duplicated,
// separately maintained, in both this file and FigureGrid.element.ts.
// Only Figure's own genuinely distinct props are listed directly here.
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
