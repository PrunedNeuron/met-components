import type { PropSecurityCategory } from "../contracts/componentContract";

const SAFE_SCHEMES = new Set(["http", "https", "mailto"]);
const SCHEME = /^([a-z][a-z0-9+.-]*):/i;

/** Browser-side equivalent of the DokuWiki URL policy. */
export function isSafeUrl(value: string, allowData: boolean): boolean {
  // WHATWG URL parsing removes ASCII tab/LF/CR before parsing. Mirror it
  // here so `java\tscript:` cannot become active only after validation.
  const normalized = value.replace(/[\t\n\r]/g, "").trim();
  const scheme = SCHEME.exec(normalized)?.[1]?.toLowerCase();
  return (
    !scheme || SAFE_SCHEMES.has(scheme) || (allowData && scheme === "data")
  );
}

/**
 * `data:` candidates are intentionally rejected in srcset. Their mandatory
 * comma is ambiguous with the candidate separator unless a full WHATWG
 * parser is used; a plain `src` remains the supported inline-image path.
 */
export function isSafeSrcset(value: string): boolean {
  const normalized = value.replace(/[\t\n\r]/g, "");
  return normalized.split(",").every((candidate) => {
    const trimmed = candidate.trim();
    if (!trimmed) return true;
    const url = trimmed.split(/\s+/, 1)[0] ?? "";
    return !url.toLowerCase().startsWith("data:") && isSafeUrl(url, false);
  });
}

export function validateSecurityValue(
  value: unknown,
  security: PropSecurityCategory,
): unknown {
  if (typeof value !== "string") return value;
  if (security === "image-url")
    return isSafeUrl(value, true) ? value : undefined;
  if (security === "navigation-url")
    return isSafeUrl(value, false) ? value : undefined;
  if (security === "srcset") return isSafeSrcset(value) ? value : undefined;
  return value;
}
