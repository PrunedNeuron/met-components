import baseStyles from "../../shared/figure-base.css?inline";
import { MATH_FONT } from "../../shared/mathConfig";
import { defineElementWithAliases } from "../../shared/r2wcWithStyles";
import { getSheet } from "../../shared/stylesheets";
// biome-ignore lint/suspicious/noShadowRestrictedNames: see Math.tsx's own comment - deliberate, matches the public <met-math> tag.
import { Math } from "./Math";
import styles from "./Math.css?inline";
import { MATH_PROP_SCHEMA } from "./Math.propSchema";

// figure-base.css adopted here too, for its shared animation-token :host
// block - the lightbox-specific rules elsewhere in it simply don't match
// anything in this component, at no extra cost (same cached sheet object).
const sheets = [getSheet("figure-base", baseStyles), getSheet("math", styles)];

// KaTeX's CSS is static and known up front, so in KaTeX mode it's fine to
// adopt it eagerly here via a static import - <met-math> always needs
// some math CSS, unlike Figure/FigureGrid where it's conditional on a
// caption containing math, and this chunk itself is only ever fetched
// when a page uses <met-math>. MathJax's CSS is adaptive (grows as more
// math is typeset) and can't be known at element-definition time, so
// it's adopted per-render instead, directly by Math.tsx. Branching on
// MATH_FONT (not a static katex import unconditionally) keeps its
// ~1.4MB payload out of this chunk when MathJax is configured.
if (!MATH_FONT) {
  const katexCss = await import("katex/dist/katex.min.css?inline");
  sheets.push(getSheet("katex", katexCss.default));
}

// "met-math" is canonical; "wiki-math" is a permanent alias - see
// Figure.element.ts's own comment for the full rationale. The props
// schema itself lives in Math.propSchema.ts, same reasoning as Figure's.
defineElementWithAliases(
  ["met-math", "wiki-math"],
  Math,
  {
    props: MATH_PROP_SCHEMA,
    shadow: "open",
  },
  sheets,
);
