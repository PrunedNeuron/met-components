// A direct, STATIC import here (not the shared lazy loadKatexCss()) is
// deliberate: <met-math> exists specifically to render math, so unlike
// Figure/FigureGrid (where math is optional, hence lazy-loaded only when
// actually detected in a caption), this component always needs KaTeX's
// CSS - there's no scenario where loading it eagerly here wastes
// anything. It still only affects THIS component's own chunk once
// bundle code-splitting is in place, not Figure/FigureGrid's.
import katexCss from "katex/dist/katex.min.css?inline";
import baseStyles from "../../shared/figure-base.css?inline";
import { defineElementWithAliases } from "../../shared/r2wcWithStyles";
import { getSheet } from "../../shared/stylesheets";
// biome-ignore lint/suspicious/noShadowRestrictedNames: see Math.tsx's own comment - deliberate, matches the public <met-math> tag.
import { Math } from "./Math";
import styles from "./Math.css?inline";

// figure-base.css adopted here too - the shared animation-token :host
// block is what actually matters for this component, not the
// lightbox-specific rules elsewhere in the same file, which simply
// don't match anything here and cost nothing extra since it's the same
// cached stylesheet object every other component already adopts.
const sheets = [
  getSheet("figure-base", baseStyles),
  getSheet("katex", katexCss),
  getSheet("math", styles),
];

// "met-math" is canonical; "wiki-math" is a permanent alias - see
// Figure.element.ts's own comment for the full rationale.
defineElementWithAliases(
  ["met-math", "wiki-math"],
  Math,
  {
    props: { tex: "string", display: "boolean" },
    shadow: "open",
  },
  sheets,
);
