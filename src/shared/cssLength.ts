/**
 * Small, dependency-free CSS length validation shared by components that
 * write an author-supplied length into an inline style/custom property
 * (`<met-table>`'s widths, `<met-project>`'s `max-width`). Validating
 * before writing means a malformed or hostile value (`url(...)`, a stray
 * `;`, braces) never reaches the stylesheet - an invalid value is simply
 * ignored and the component's own default applies.
 */

/** A bare, non-negative decimal number - interpreted as pixels. */
export const NUMBER = /^\d+(?:\.\d+)?$/;

/** A non-negative number with one of the commonly authored absolute/relative units. */
export const LENGTH = /^\d+(?:\.\d+)?(?:px|%|rem|em|ch|ex|vw|vh|cm|mm|in|pt)$/;

/** `LENGTH` plus the viewport/container units a page-level width may sensibly use. */
const WIDE_LENGTH =
  /^\d+(?:\.\d+)?(?:px|%|rem|em|ch|ex|vw|vh|vmin|vmax|svw|lvw|dvw|cqi|cqw|cm|mm|in|pt)$/i;

/** `min()`/`max()`/`clamp()`/`calc()` with only length-ish characters inside. */
const LENGTH_FUNCTION = /^(?:min|max|clamp|calc)\([0-9a-z\s.,%+\-*/()]*\)$/i;

/** A bare number is px; a number with a known unit is kept; anything else is rejected. */
export function toLength(token: string | undefined): string | null {
  if (!token) return null;
  if (NUMBER.test(token)) return `${token}px`;
  return LENGTH.test(token) ? token : null;
}

/**
 * A usable `max-width` value, or `null`:
 *   - a positive bare number -> `"<n>px"` (the historical unitless form);
 *   - a positive number with a unit (`80%`, `60rem`, `90vw`, `70cqi`);
 *   - a `min()`/`max()`/`clamp()`/`calc()` expression the browser itself
 *     accepts for `max-width` (checked with `CSS.supports` when available).
 * Zero, negative and unparseable values are rejected.
 */
export function toMaxWidth(value: string | number | undefined): string | null {
  if (value === undefined || value === null) return null;
  if (typeof value === "number") {
    return Number.isFinite(value) && value > 0 ? `${value}px` : null;
  }
  // Matched case-insensitively, but returned as authored: custom
  // property names inside an expression (`var(--SidebarWidth)`) are
  // case-sensitive, so lowercasing the value would change what it reads.
  const v = value.trim();
  if (v === "" || v.length > 120) return null;
  if (NUMBER.test(v)) return Number(v) > 0 ? `${v}px` : null;
  if (WIDE_LENGTH.test(v)) return Number.parseFloat(v) > 0 ? v : null;
  if (LENGTH_FUNCTION.test(v)) {
    if (typeof CSS !== "undefined" && typeof CSS.supports === "function") {
      return CSS.supports("max-width", v) ? v : null;
    }
    return v;
  }
  return null;
}

/** Units a spacing/size value may use: the `LENGTH` units plus the
 * line-height-relative (`lh`, `rlh`) and container-relative (`cqi`)
 * units a typographic spacing value sensibly uses. */
const SPACING_LENGTH =
  /^\d+(?:\.\d+)?(?:px|%|rem|em|ch|ex|lh|rlh|vw|vh|vmin|vmax|cqi|cqw|pt)$/i;

export type SpacingKind = "length" | "font-size" | "line-height";

/**
 * Resolves a "preset or exact value" prop (`gap`, `padding`, `indent`,
 * `size`, `leading`, ...) to a CSS value, or `null` when it is absent or
 * invalid (the component then keeps its own default - the same
 * ignore-don't-break model as `toMaxWidth`):
 *   - a preset token (`"sm"`, `"lg"`, ...) -> its value from `presets`;
 *   - a bare non-negative number -> px for lengths (`gap="6"`), a
 *     unitless ratio for `line-height` (`leading="1.45"`), and a multiple
 *     of the inherited size for `font-size` (`size="0.9"` = 0.9em);
 *   - a non-negative number with a unit (`0.75em`, `12px`, `1lh`, `2ch`,
 *     `90%`, ...) -> kept as authored;
 *   - `min()`/`max()`/`clamp()`/`calc()` -> kept only when the browser
 *     itself accepts it for the property (`CSS.supports`).
 * Anything else - negative numbers, `url(...)`, `;`, braces, `var()` -
 * is rejected, so an authored value can only ever be a length.
 */
export function resolveSpacing(
  value: string | number | undefined | null,
  presets: Readonly<Record<string, string>>,
  kind: SpacingKind = "length",
): string | null {
  if (value === undefined || value === null) return null;
  const v = String(value).trim();
  if (v === "" || v.length > 120) return null;
  const preset = presets[v.toLowerCase()];
  if (preset !== undefined) return preset;
  if (NUMBER.test(v)) {
    if (kind === "line-height") return v;
    if (kind === "font-size") return `${v}em`;
    return `${v}px`;
  }
  if (SPACING_LENGTH.test(v)) return v;
  if (LENGTH_FUNCTION.test(v) && !/var\(/i.test(v)) {
    const property =
      kind === "font-size"
        ? "font-size"
        : kind === "line-height"
          ? "line-height"
          : "padding-inline-start";
    if (typeof CSS !== "undefined" && typeof CSS.supports === "function") {
      return CSS.supports(property, v) ? v : null;
    }
    return v;
  }
  return null;
}
