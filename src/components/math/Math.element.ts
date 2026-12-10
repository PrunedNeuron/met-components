import { mathContract } from "../../contracts/math.contract";
import { defineMetElement } from "../../custom-elements/defineMetElement";
import { ensureCopyMathAsTexListener } from "../../shared/copyableMath";
import baseStyles from "../../shared/figure-base.css?inline";
import { getSheet } from "../../shared/stylesheets";
// biome-ignore lint/suspicious/noShadowRestrictedNames: see Math.tsx's own comment - deliberate, matches the public <met-math> tag.
import { Math } from "./Math";
import styles from "./Math.css?inline";

// figure-base.css adopted here too, for its shared animation-token :host
// block - the lightbox-specific rules elsewhere in it simply don't match
// anything in this component, at no extra cost (same cached sheet object).
const sheets = [getSheet("figure-base", baseStyles), getSheet("math", styles)];

// MathJax's CSS is adaptive (grows as more math is typeset) and can't be
// known at element-definition time, so Math.tsx adopts it per render.

// "met-math" is canonical; "wiki-math" (mathContract's alias) is a
// permanent alias - see Figure.element.ts's own comment for the full
// rationale. The contract itself lives in src/contracts/math.contract.ts,
// same reasoning as Figure's.
// One document-level handler so copied math pastes as its LaTeX source -
// registered here (not via richTextCore) so a page with only standalone
// <met-math> gets it too.
ensureCopyMathAsTexListener();

defineMetElement(mathContract, Math, sheets);
