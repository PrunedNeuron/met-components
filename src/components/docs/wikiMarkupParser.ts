/**
 * A client-side, browser-only re-implementation of
 * `dokuwiki-plugin/metcomponents/syntax.php`'s own tag/attribute parsing -
 * built specifically for the Storybook "Playground" (`Playground.tsx`), so
 * a reader can type real `<met ...>`/`<wc ...>` wiki markup and see exactly
 * what the real PHP plugin would turn it into, with no server involved.
 *
 * This deliberately mirrors syntax.php's own two regexes as closely as
 * possible (see that file's own extensive comments for the reasoning
 * behind each detail - quote-aware tag matching, DOTALL for multi-line
 * attribute values, bare boolean attributes defaulting to the string
 * `"true"`) rather than reinventing a parser with different edge-case
 * behavior. It is NOT the authoritative parser - the real one is PHP,
 * runs server-side, and is the only one that actually matters for
 * production wiki pages. Treat any difference between this and the real
 * plugin's behavior as a bug in THIS file, not a spec.
 */

export type ParsedWikiTag = {
  /** The bare component name, e.g. "figure", "figure-grid", "math". */
  name: string;
  /** Raw attribute name (kebab-case, exactly as written) → raw string value. */
  attrs: Record<string, string>;
};

export type ParseResult =
  | { ok: true; tag: ParsedWikiTag }
  | { ok: false; error: string };

// Mirrors syntax.php's connectTo() Lexer pattern: `<(?:met|wc)\s+...>`,
// quote-aware so a `>` inside a quoted attribute value (e.g. an embedded
// `<br>` in a caption) isn't mistaken for the tag's own close. Anchored to
// the whole (trimmed) input - the playground edits exactly one tag at a
// time, not a page of surrounding wiki text.
const TAG_PATTERN =
  /^<(met|wc)\s+([a-zA-Z][a-zA-Z0-9-]*)\s*((?:[^'">]|"[^"]*"|'[^']*')*)>$/;

// Mirrors parseAttrs() exactly: name, optional ="value"/='value' (DOTALL via
// [\s\S] instead of PHP's /s flag), bare token → the literal string "true".
const ATTR_PATTERN = /([a-zA-Z][a-zA-Z0-9-]*)(?:\s*=\s*(["'])([\s\S]*?)\2)?/g;

function parseAttrs(raw: string): Record<string, string> {
  const result: Record<string, string> = {};
  for (const m of raw.matchAll(ATTR_PATTERN)) {
    const name = m[1]?.toLowerCase();
    if (!name) continue;
    result[name] = m[3] ?? "true";
  }
  return result;
}

export function parseWikiMarkup(source: string): ParseResult {
  const trimmed = source.trim();
  if (!trimmed) {
    return {
      ok: false,
      error: "Nothing to render yet — start typing a <met ...> tag.",
    };
  }
  const match = trimmed.match(TAG_PATTERN);
  if (!match) {
    return {
      ok: false,
      error:
        "Couldn't parse this as a <met NAME ...> or <wc NAME ...> tag. " +
        "Check that it starts with <met (or <wc), names a component, and ends with a single closing >.",
    };
  }
  const [, , name, attrsRaw] = match;
  if (!name) {
    return { ok: false, error: "Missing component name after <met." };
  }
  return {
    ok: true,
    tag: { name: name.toLowerCase(), attrs: parseAttrs(attrsRaw ?? "") },
  };
}
