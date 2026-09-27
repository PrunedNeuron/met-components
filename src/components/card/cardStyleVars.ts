import type { CSSProperties } from "react";
import { isNonNegative, makeVarSetter } from "../../shared/cssVars";
import { SHADOW_PRESETS } from "../../shared/shadowPresets";

export type CardStyleProps = {
  background?: string;
  mediaBackground?: string;
  textColor?: string;
  mutedColor?: string;
  accentColor?: string;
  radius?: number;
  shadow?: "none" | "soft" | "medium" | "strong";
  borderWidth?: number;
  borderColor?: string;
  borderOpacity?: number;
  padding?: number;
  contentPadding?: number;
  titleSize?: string;
  imageHeight?: number;
  imageRadius?: number;
  hoverIntensity?: number;
  hoverDuration?: number;
};

/**
 * Builds the CSS custom-property style object every Card render starts
 * from - the Card-specific counterpart to `shared/frameStyleVars.ts`'s
 * `buildFrameStyleVars` (Figure/FigureGrid's own version), following the
 * exact same override-var pattern that fixed Figure's `variant="modern"`
 * bug: for each explicit appearance prop, this writes BOTH the ordinary
 * `--met-card-*` variable (read directly by base/`plain` styling) AND a
 * parallel `-override` variable (read by preset variant CSS via
 * `var(--met-card-x-override, var(--met-card-<variant>-x-default))`),
 * written ONLY when the prop is genuinely explicit - not merely present
 * at its ordinary default - so a preset can distinguish "author wrote
 * nothing" from "author explicitly set this value". See Card.css's own
 * comment for the variant CSS side of this mechanism.
 */
export function buildCardStyleVars(props: CardStyleProps): CSSProperties {
  const {
    background,
    mediaBackground,
    textColor,
    mutedColor,
    accentColor,
    radius,
    shadow,
    borderWidth,
    borderColor,
    borderOpacity,
    padding,
    contentPadding,
    titleSize,
    imageHeight,
    imageRadius,
    hoverIntensity,
    hoverDuration,
  } = props;

  const style: CSSProperties = {};
  const setVar = makeVarSetter(style);

  const shadowValue = shadow ? SHADOW_PRESETS[shadow] : undefined;

  // Ordinary tokens - read directly by base/plain styling.
  setVar("--met-card-bg", background);
  setVar("--met-card-media-bg", mediaBackground);
  setVar("--met-card-text", textColor);
  setVar("--met-card-muted", mutedColor);
  setVar("--met-card-accent", accentColor);
  if (isNonNegative(radius)) setVar("--met-card-radius", `${radius}px`);
  setVar("--met-card-shadow", shadowValue);
  if (isNonNegative(borderWidth)) {
    setVar("--met-card-border-width", `${borderWidth}px`);
  }
  setVar("--met-card-border-color", borderColor);
  if (borderOpacity !== undefined && Number.isFinite(borderOpacity)) {
    setVar(
      "--met-card-border-opacity",
      String(Math.min(Math.max(borderOpacity, 0), 1)),
    );
  }
  if (isNonNegative(padding)) setVar("--met-card-padding", `${padding}px`);
  if (isNonNegative(contentPadding)) {
    setVar("--met-card-content-padding", `${contentPadding}px`);
  }
  // A raw CSS font-size value (e.g. "1.25rem", "20px", a clamp()
  // expression) - written through verbatim, never suffixed with "px" the
  // way the numeric px-based tokens above are. No parallel `-override`
  // token: unlike the props above, no variant preset defines a competing
  // `--met-card-*-title-size-default`, so this ordinary custom property
  // is sufficient on its own.
  setVar("--met-card-title-size", titleSize);
  if (isNonNegative(imageHeight)) {
    setVar("--met-card-image-height", `${imageHeight}px`);
  }
  if (isNonNegative(imageRadius)) {
    setVar("--met-card-image-radius", `${imageRadius}px`);
  }
  if (isNonNegative(hoverIntensity)) {
    setVar("--met-card-hover-intensity", String(hoverIntensity));
  }
  if (isNonNegative(hoverDuration)) {
    setVar("--met-card-hover-duration", `${hoverDuration}s`);
  }

  // Parallel preset-override tokens - never declared with a fallback in
  // any stylesheet, only ever written here, and only when genuinely
  // explicit.
  setVar("--met-card-bg-override", background);
  setVar("--met-card-media-bg-override", mediaBackground);
  if (isNonNegative(radius)) {
    setVar("--met-card-radius-override", `${radius}px`);
  }
  setVar("--met-card-shadow-override", shadowValue);
  if (isNonNegative(borderWidth)) {
    setVar("--met-card-border-width-override", `${borderWidth}px`);
  }
  setVar("--met-card-border-color-override", borderColor);
  if (borderOpacity !== undefined && Number.isFinite(borderOpacity)) {
    setVar(
      "--met-card-border-opacity-override",
      String(Math.min(Math.max(borderOpacity, 0), 1)),
    );
  }
  if (isNonNegative(padding)) {
    setVar("--met-card-padding-override", `${padding}px`);
  }
  if (isNonNegative(contentPadding)) {
    setVar("--met-card-content-padding-override", `${contentPadding}px`);
  }
  if (isNonNegative(imageHeight)) {
    setVar("--met-card-image-height-override", `${imageHeight}px`);
  }
  if (isNonNegative(imageRadius)) {
    setVar("--met-card-image-radius-override", `${imageRadius}px`);
  }

  return style;
}
