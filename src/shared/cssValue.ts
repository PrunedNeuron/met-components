/**
 * Validators for author-supplied CSS values that are written into custom
 * properties - shared by every component that accepts them, so a value
 * either works the same everywhere or is ignored the same everywhere.
 * Lengths live next door in `cssLength.ts`.
 */

/**
 * A CSS color, or `null` when the value is not one. Validated before it
 * reaches a stylesheet so a malformed or hostile value (`url(...)`, a
 * stray `;`) is ignored rather than written. Uses the browser's own
 * parser where available, a conservative character allowlist otherwise.
 */
export function toColor(value: string | undefined | null): string | null {
  const v = value?.trim();
  if (!v || v.length > 120) return null;
  if (typeof CSS !== "undefined" && typeof CSS.supports === "function") {
    return CSS.supports("color", v) ? v : null;
  }
  return /^[#\w(),.%\s/-]+$/.test(v) ? v : null;
}

/**
 * An `aspect-ratio`-style value (`"16/9"`, `"16:9"`, `"16 9"`, `"1.78"`)
 * as a width/height number, or `NaN` when it cannot be read.
 */
export function parseAspectRatio(ratio: string | undefined | null): number {
  if (!ratio) return Number.NaN;
  const pair = /^\s*(\d+(?:\.\d+)?)\s*[/: ]\s*(\d+(?:\.\d+)?)\s*$/.exec(ratio);
  if (pair?.[1] && pair[2]) {
    const w = Number.parseFloat(pair[1]);
    const h = Number.parseFloat(pair[2]);
    return h > 0 ? w / h : Number.NaN;
  }
  const single = Number.parseFloat(ratio);
  return Number.isFinite(single) && single > 0 ? single : Number.NaN;
}
