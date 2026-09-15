/**
 * Client-side counterpart to the DokuWiki PHP plugin's own
 * `isSafeUrl`/`isSafeSrcset` (dokuwiki-plugin/metcomponents/inc/component.php)
 * - the same scheme allowlist, so a URL that would be rejected/dropped by
 * the PHP layer when authored as wiki markup is *also* rejected here when
 * it reaches the browser by any other path (a raw `<met-figure src="...">`
 * authored directly in HTML, a JS property assignment, or a value nested
 * inside the legacy `images`/`figureDefaults` JSON blobs - none of which
 * ever pass through the PHP layer at all, and none of which had ANY
 * client-side scheme check before this - see design.md's Phase 2 audit).
 *
 * Deliberately small and single-purpose (a scheme allowlist, not a
 * general-purpose URL parser/sanitizer) - this is a defense-in-depth
 * boundary for the genuinely exploitable sinks (a real `<a href>`,
 * `window.open()`), not a replacement for the PHP layer's own validation
 * of wiki-authored content, and not meant to catch every conceivable
 * malformed URL - only scheme-based script-injection vectors
 * (`javascript:`, and `data:` where it isn't explicitly allowed).
 */

const SAFE_SCHEMES = new Set(["http:", "https:", "mailto:"]);
const SCHEME_PATTERN = /^([a-zA-Z][a-zA-Z0-9+.-]*):/;

/**
 * A relative URL (no scheme at all - `"/media/x.png"`, `"x.png"`) is
 * always safe: the browser resolves it against the current page's own
 * origin, which can never itself be a `javascript:`/other dangerous
 * scheme. An absolute URL is safe only if its scheme is `http:`/`https:`/
 * `mailto:`, or (when `allowData` is set - image sources only, matching
 * the PHP layer's own `isSafeUrl($url, true)` for `security: "image-url"`
 * fields) `data:`.
 */
export function isSafeUrl(url: string, allowData: boolean): boolean {
  // Browsers strip every ASCII tab/newline character (\t \n \r) from a
  // URL wherever it occurs - not just at the ends - before parsing it
  // (the WHATWG URL spec's own normalization step). `.trim()` alone only
  // handles a LEADING/TRAILING one; an EMBEDDED one (e.g.
  // "java\nscript:alert(1)") would otherwise split the scheme token so
  // SCHEME_PATTERN finds no match at all here (falling through to the
  // "no scheme -> safe, relative URL" branch below), while the browser
  // still normalizes and parses it as a genuine `javascript:` URL - a
  // real, reported bypass, not a hypothetical.
  const withoutUrlControls = url.replace(/[\t\n\r]/g, "");
  const trimmed = withoutUrlControls.trim();
  if (trimmed === "") return true;
  const scheme = SCHEME_PATTERN.exec(trimmed)?.[1]?.toLowerCase();
  if (!scheme) return true;
  if (scheme === "data") return allowData;
  return SAFE_SCHEMES.has(`${scheme}:`);
}

/**
 * `srcset`'s own candidate-list syntax (`"a.jpg 480w, b.jpg 900w"`) -
 * every candidate's URL must itself be safe, `data:` never allowed
 * (matching the PHP layer's own `isSafeSrcset`, and its own comment on
 * why: a naive comma-split would otherwise misparse a `data:` URI's
 * required internal comma).
 */
export function isSafeSrcset(srcset: string): boolean {
  return srcset
    .split(",")
    .every((candidate) =>
      isSafeUrl(candidate.trim().split(/\s+/)[0] ?? "", false),
    );
}
