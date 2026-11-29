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
