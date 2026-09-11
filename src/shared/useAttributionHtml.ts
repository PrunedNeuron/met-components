import { useMemo } from "react";
import { sanitizeRichText } from "./RichCaption";

/**
 * Combines optional source/credit/license metadata into one sanitized
 * HTML line - "Source: NASA GSFC · Credit: J. Smith · License: CC BY 4.0" -
 * omitting whichever fields are absent, and returning "" (rendering
 * nothing) when none are set. Each value may contain rich HTML (e.g. a
 * link to the actual license text), sanitized through the same DOMPurify
 * pipeline as caption/title (see shared/RichCaption.tsx) - authored by
 * the same trusted wiki editors, so the same trust level applies.
 */
export function useAttributionHtml(
  source: string | undefined,
  credit: string | undefined,
  license: string | undefined,
): string {
  return useMemo(() => {
    const parts: string[] = [];
    if (source) parts.push(`Source: ${source}`);
    if (credit) parts.push(`Credit: ${credit}`);
    if (license) parts.push(`License: ${license}`);
    if (parts.length === 0) return "";
    return sanitizeRichText(parts.join(" &middot; "));
  }, [source, credit, license]);
}
