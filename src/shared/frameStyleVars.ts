import type { CSSProperties } from "react";
import { isNonNegative, isPositive, makeVarSetter } from "./cssVars";
import { SHADOW_PRESETS } from "./shadowPresets";

/**
 * The styling props Figure and FigureGrid both declare identically -
 * one shared type and builder so a token/unit change is written once
 * instead of in two independently-drifting `setVar(...)` call sites.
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
 * render starts from. `display: "contents"` defaults to included -
 * both top-level callers apply this to an otherwise-invisible WRAPPER div
 * whose only job is making these custom properties visible to the
 * lightbox (a SIBLING, not a descendant, of the main figure/grid markup -
 * see Figure.css's :host comment for why that split otherwise silently
 * breaks anything in the lightbox depending on these values).
 *
 * Pass `includeDisplayContents: false` for any OTHER element these same
 * custom properties need setting on (e.g. one grid item's own `<li>` -
 * see FigureGrid.tsx's GridItem) - a real, visible box that must keep
 * generating its own layout box, not collapse into `display: contents`
 * the way the wrapper deliberately does. Getting this wrong is a real,
 * easy-to-hit bug: `display: contents` on a flex item removes its own box
 * entirely, promoting its children to be the flex container's items
 * instead - confirmed the hard way (a grid item's own `flex-basis`/
 * `position: relative` silently doing nothing once its `<li>` had this
 * unconditionally applied).
 */
export function buildFrameStyleVars(
  props: FrameStyleProps,
  { includeDisplayContents = true }: { includeDisplayContents?: boolean } = {},
): CSSProperties {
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

  const style: CSSProperties = includeDisplayContents
    ? { display: "contents" }
    : {};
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
