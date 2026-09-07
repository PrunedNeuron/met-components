import baseStyles from "../../shared/figure-base.css?inline";
import { MATH_FONT } from "../../shared/mathConfig";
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
const sheets = [getSheet("figure-base", baseStyles), getSheet("math", styles)];

// KaTeX's CSS is static and known up front, so (only in KaTeX mode) it's
// still fine to adopt it once here, eagerly, exactly as before Phase 6 -
// <met-math> always needs SOME math CSS, unlike Figure/FigureGrid where
// it's conditional on a caption actually containing math. A direct,
// STATIC import (not the shared lazy loadKatexCss()) is what makes this
// possible: there's no scenario where loading it eagerly here wastes
// anything, since this whole chunk is itself only ever fetched when a
// page actually uses <met-math>.
//
// MathJax's CSS, by contrast, is adaptive (grows as more math is
// typeset - see shared/mathjax/engine.ts) and can't be known at element-
// definition time, so it's adopted per-render instead, directly by
// Math.tsx - see that file's own comment. Branching on MATH_FONT here
// (a build-time constant, see mathConfig.ts) rather than statically
// importing katex's CSS unconditionally is what keeps that ~1.4MB
// payload out of this chunk entirely when MathJax is the configured
// engine - confirmed by inspecting the real built chunk after this
// change (see PROJECT_PLAN.md's Phase 6 section).
if (!MATH_FONT) {
  const katexCss = await import("katex/dist/katex.min.css?inline");
  sheets.push(getSheet("katex", katexCss.default));
}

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
