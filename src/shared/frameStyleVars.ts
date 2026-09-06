import type { CSSProperties } from "react";
import { isNonNegative, isPositive, makeVarSetter } from "./cssVars";
import { SHADOW_PRESETS } from "./shadowPresets";

/**
 * The styling props Figure and FigureGrid both declare identically -
 * confirmed by direct comparison of their .element.ts prop schemas,
 * this whole set (10 props) was previously duplicated byte-for-byte in
 * both Figure.tsx and FigureGrid.tsx's own inline `setVar(...)` calls.
 * One shared type + one shared builder function means a future change
 * (a new token, a changed unit, a bug in one) is written once and
 * automatically applies to both, rather than needing the same edit
 * made twice and risking the two silently drifting apart - exactly the
 * failure mode this project's own CSS files already called out and
 * fixed once before for shared *.css rules (see figure-base.css's own
 * header comment) but hadn't yet been applied to this parallel
 * duplication in the *.tsx style-var logic.
 */
export type FrameStyleProps = {
  width?: number;
  captionMinWidth?: number;
  radius?: number;
  shadow?: "none" | "soft" | "medium" | "strong";
  accentColor?: string;
  background?: string;
  borderWidth?: number;
  borderColor?: string;
  borderOpacity?: number;
  hoverIntensity?: number;
  hoverDuration?: number;
};

/**
 * Builds the CSS custom-property style object every Figure/FigureGrid
 * render starts from. `display: "contents"` is included unconditionally -
 * both callers apply it to an otherwise-invisible wrapper div whose only
 * job is making these custom properties visible to the lightbox (a
 * SIBLING, not a descendant, of the main figure/grid markup - see
 * Figure.css's :host comment for why that split otherwise silently
 * breaks anything in the lightbox depending on these values).
 */
export function buildFrameStyleVars(props: FrameStyleProps): CSSProperties {
  const {
    width,
    captionMinWidth,
    radius,
    shadow,
    accentColor,
    background,
    borderWidth,
    borderColor,
    borderOpacity,
    hoverIntensity,
    hoverDuration,
  } = props;

  const style: CSSProperties = { display: "contents" };
  const setVar = makeVarSetter(style);

  if (isPositive(width)) setVar("--met-figure-max-width", `${width}px`);
  if (isPositive(captionMinWidth)) {
    setVar("--met-caption-min-width", `${captionMinWidth}px`);
  }
  if (isNonNegative(radius)) setVar("--met-figure-radius", `${radius}px`);
  setVar("--met-figure-shadow", shadow ? SHADOW_PRESETS[shadow] : undefined);
  setVar("--met-figure-accent", accentColor);
  setVar("--met-figure-bg", background);
  if (isNonNegative(borderWidth)) {
    setVar("--met-figure-border-width", `${borderWidth}px`);
  }
  setVar("--met-figure-border-color", borderColor);
  if (borderOpacity !== undefined && Number.isFinite(borderOpacity)) {
    setVar(
      "--met-figure-border-opacity",
      String(Math.min(Math.max(borderOpacity, 0), 1)),
    );
  }
  if (isNonNegative(hoverIntensity)) {
    setVar("--met-figure-hover-intensity", String(hoverIntensity));
  }
  if (isNonNegative(hoverDuration)) {
    setVar("--met-figure-hover-duration", `${hoverDuration}s`);
  }

  return style;
}
