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
  // isNonNegative, not isPositive: 0 is a meaningful, explicit value here
  // (disables the reading-width floor entirely - see Figure.css's
  // `.met-figure--has-caption` comment) that must actually reach the CSS
  // var as `0px`, not be treated as "not set" and silently fall back to
  // the :host default (320px) the way an unset value should.
  if (isNonNegative(captionMinWidth)) {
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

  // Preset-override vars: variant="modern" (and any future preset variant)
  // reads its own literal defaults from figure-base.css's always-declared
  // --met-figure-modern-* tokens, so a plain `var(--met-figure-shadow,
  // fallback)` CSS fallback can never fire - the generic tokens above are
  // ALSO always declared on :host with real values, meaning "unset" and
  // "explicitly the same as the default" are indistinguishable in CSS.
  // These parallel "-override" vars are never declared in any stylesheet,
  // only ever written here, and only when the prop is genuinely explicit -
  // so `var(--met-figure-shadow-override, var(--met-figure-modern-shadow))`
  // in Figure.css can correctly fall through to the preset default when
  // the author wrote nothing, while still honoring an explicit override
  // (including an explicit "back to the generic default" value).
  if (isNonNegative(radius)) {
    setVar("--met-figure-radius-override", `${radius}px`);
  }
  setVar(
    "--met-figure-shadow-override",
    shadow ? SHADOW_PRESETS[shadow] : undefined,
  );
  if (isNonNegative(borderWidth)) {
    setVar("--met-figure-border-width-override", `${borderWidth}px`);
  }
  setVar("--met-figure-border-color-override", borderColor);
  if (borderOpacity !== undefined && Number.isFinite(borderOpacity)) {
    setVar(
      "--met-figure-border-opacity-override",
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
