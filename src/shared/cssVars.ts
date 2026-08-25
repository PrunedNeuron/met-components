import type { CSSProperties } from "react";

/**
 * Returns a setter that writes a CSS custom property onto `style`, but
 * only when `value` is actually defined - undefined values are simply
 * omitted rather than written as "undefined", letting the property fall
 * through to its :host default. Every component in this project that
 * exposes design-token props (Figure, FigureGrid) builds its inline style
 * object this exact way; this used to be a separately-defined, identical
 * closure in each file.
 */
export function makeVarSetter(style: CSSProperties) {
  return (name: string, value: string | undefined) => {
    if (value !== undefined) (style as Record<string, string>)[name] = value;
  };
}

/**
 * True for a genuinely positive, finite number - the validation used for
 * props where 0 is meaningless and should be treated as "not set" (width,
 * columns, rowHeight, per-image width/height overrides, ...).
 */
export function isPositive(n: number | undefined): n is number {
  return typeof n === "number" && Number.isFinite(n) && n > 0;
}

/**
 * True for a finite number that's zero or greater - the validation used
 * for props where an explicit 0 is a legitimate, meaningful value (radius,
 * borderWidth, hoverIntensity, hoverDuration, ...), unlike isPositive.
 */
export function isNonNegative(n: number | undefined): n is number {
  return typeof n === "number" && Number.isFinite(n) && n >= 0;
}
