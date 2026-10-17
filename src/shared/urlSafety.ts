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

const SAFE_SCHEMES = new Set(["http", "https", "mailto"]);
const SCHEME_PATTERN = /^([a-zA-Z][a-zA-Z0-9+.-]*):/;
/** ASCII whitespace as the HTML `srcset` parser defines it (no `\v`, no NBSP). */
const SRCSET_WHITESPACE = /[\t\n\f\r ]+/;

/** True for a C0 control or space (U+0000-U+0020). */
function isC0OrSpace(code: number): boolean {
  return code <= 0x20;
}

/**
 * The URL string as a browser's URL parser sees it before reading the
 * scheme (WHATWG URL): leading/trailing C0 controls and spaces stripped,
 * every ASCII tab/LF/CR removed wherever it occurs. `.trim()` is not
 * equivalent - it keeps `\x01`-style controls (which browsers strip) and
 * strips NBSP (which browsers keep).
 */
function browserNormalizedUrl(url: string): string {
  const withoutTabsAndNewlines = url.replace(/[\t\n\r]/g, "");
  let start = 0;
  let end = withoutTabsAndNewlines.length;
  while (start < end && isC0OrSpace(withoutTabsAndNewlines.charCodeAt(start)))
    start++;
  while (end > start && isC0OrSpace(withoutTabsAndNewlines.charCodeAt(end - 1)))
    end--;
  return withoutTabsAndNewlines.slice(start, end);
}

/**
 * A relative URL (no scheme at all - `"/media/x.png"`, `"x.png"`) is
 * always safe: the browser resolves it against the current page's own
 * origin, which can never itself be a `javascript:`/other dangerous
 * scheme. An absolute URL is safe only if its scheme is `http:`/`https:`/
 * `mailto:`, or (when `allowData` is set - image sources only, matching
 * the PHP layer's own `isSafeUrl($url, true)` for `security: "image-url"`
 * fields) `data:`.
 *
 * The scheme is read exactly as the browser reads it (see
 * browserNormalizedUrl(); a scheme is then a letter followed by
 * letters/digits/`+.-` up to the first `:`), so no spelling a browser
 * normalizes to `javascript:` - `" javascript:"`, `"java\nscript:"`,
 * `"\x01javascript:"` - is mistaken for a relative URL. The PHP plugin's
 * `isSafeUrl()` implements the identical rule; both are pinned by the
 * shared vectors in tests/browser/fixtures/url-safety-cases.json.
 */
export function isSafeUrl(url: string, allowData: boolean): boolean {
  const scheme = SCHEME_PATTERN.exec(browserNormalizedUrl(url))?.[1];
  if (!scheme) return true;
  const lower = scheme.toLowerCase();
  if (lower === "data") return allowData;
  return SAFE_SCHEMES.has(lower);
}

/**
 * `srcset`'s own candidate-list syntax (`"a.jpg 480w, b.jpg 900w"`) -
 * every candidate's URL must itself be safe, `data:` never allowed
 * (matching the PHP layer's own `isSafeSrcset`, and its own comment on
 * why: a naive comma-split would otherwise misparse a `data:` URI's
 * required internal comma). Candidates are tokenized on the same ASCII
 * whitespace the browser's srcset parser uses, so the first token is the
 * URL the browser would actually load.
 *
 * `allowData` is for the runtime's own image sinks only (values that never
 * passed through PHP): a `data:` image is as harmless in a srcset as in a
 * `src`. Comma-splitting can only over-reject - every URL the browser
 * reads starts at a split point - so a script scheme still cannot hide
 * behind a `data:` URL's internal comma. The PHP layer and the docs
 * compiler keep `data:` out of srcset, as before.
 */
export function isSafeSrcset(srcset: string, allowData = false): boolean {
  return srcset.split(",").every((candidate) => {
    const url = candidate.split(SRCSET_WHITESPACE).find((t) => t !== "");
    return url === undefined || isSafeUrl(url, allowData);
  });
}
