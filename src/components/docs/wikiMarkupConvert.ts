/**
 * Derives the raw-custom-element-HTML and React-JSX equivalents of a
 * single authored `<met NAME ...>`/`<wc NAME ...>` wiki-markup string -
 * the single source of truth for the CodeTabs component. Built on top of
 * wikiMarkupParser.ts's own `parseWikiMarkup` (reused as-is, not
 * reparsed) plus componentSchemas.ts's real prop-type tables, so the
 * generated code is only ever as accurate as the real component
 * contracts (src/contracts/*.contract.ts) - never a hand-maintained
 * second copy of them.
 */

import {
  COMPONENT_SCHEMAS,
  type ComponentSchemaEntry,
  type PropSchema,
} from "./componentSchemas";
import { type ParsedWikiTag, parseWikiMarkup } from "./wikiMarkupParser";

export type ConversionResult = {
  code: string;
  /**
   * Non-fatal issues (e.g. malformed "images" JSON, a non-numeric value
   * for a number-typed prop) - shown as an inline warning under this
   * specific tab; the code is still rendered (with a best-effort
   * fallback), and the other tab isn't affected.
   */
  warnings: string[];
};

export type TabsConversion =
  | { ok: true; html: ConversionResult; jsx: ConversionResult }
  | { ok: false; error: string };

// Mirrors custom-elements/propCoercion.ts's own boolean-attribute
// parsing exactly for a non-empty explicit value, not a naive
// `=== "true"` check - the wiki parser normalizes a bare wiki boolean
// token to the literal string "true", but an author can also hand-write
// `lightbox="0"`/`lightbox="no"`, which the real adapter's parser treats
// as false (this word list is load-bearing there: it's how
// `hide-lightbox-caption="false"` round-trips to a real, explicit
// `false` rather than collapsing into "absent" - see that file's own
// comment). Replicating it keeps the generated HTML/JSX truthful to what
// the real custom element will actually do with that exact attribute
// value, not just the common case.
const EXPLICIT_BOOLEAN_TRUE = /^[ty1-9]/i;
function parseBooleanAttrWord(raw: string): boolean {
  return EXPLICIT_BOOLEAN_TRUE.test(raw);
}

// No existing kebab-case -> camelCase utility exists anywhere in src/ -
// Written fresh here rather than depending on anything internal to the
// custom-element adapter.
function kebabToCamel(name: string): string {
  return name.replace(/-([a-z0-9])/g, (_, c: string) => c.toUpperCase());
}

/**
 * Parses `source` and, if it names a recognized component, derives both
 * the raw-HTML and React-JSX equivalents. Returns `{ ok: false }` for two
 * distinct failure cases a docs author could hit while adding a new
 * example: the tag itself doesn't parse (e.g. a stray unclosed quote), or
 * it parses but names a component with no entry in COMPONENT_SCHEMAS
 * (a typo, or a genuinely new component whose schema hasn't been added
 * yet). Both are meant to be surfaced loudly by the caller (CodeTabs),
 * not silently swallowed.
 */
export function convertWikiMarkup(source: string): TabsConversion {
  const parsed = parseWikiMarkup(source);
  if (!parsed.ok) return { ok: false, error: parsed.error };

  const entry: ComponentSchemaEntry | undefined =
    COMPONENT_SCHEMAS[parsed.tag.name];
  if (!entry) {
    return {
      ok: false,
      error: `Unknown component "${parsed.tag.name}" — expected one of: ${Object.keys(COMPONENT_SCHEMAS).join(", ")}.`,
    };
  }

  return {
    ok: true,
    html: toRawHtml(parsed.tag),
    jsx: toJsx(parsed.tag, entry.propSchema, entry.reactComponentName),
  };
}

// syntax.php never inspects a prop's *type* when generating HTML - it
// applies the same generic, value-only rules to every attribute
// regardless of which component or prop it belongs to: drop `on*`
// handlers, drop `src`/`full-src`/`href`/`srcset` whose scheme isn't
// allowlisted, and htmlspecialchars(..., ENT_QUOTES) everything that
// survives. Replicating that exactly - rather than re-deriving a
// "boolean" attribute's presence from the custom-element adapter's
// parsing rules, which is a DIFFERENT layer that only matters once the
// browser reads the
// resulting HTML - is both simpler and more faithful: an explicit
// `="false"`/`="0"` is data a real wiki author wrote (e.g.
// `hide-lightbox-caption="false"`, which Figure.tsx treats differently
// from the attribute being absent) and must survive unchanged, exactly
// as PHP would emit it.
const HAS_SCHEME = /^[a-zA-Z][a-zA-Z0-9+.-]*:/;
const SAFE_SCHEMES_NO_DATA = /^(?:https?|mailto):/i;
const SAFE_SCHEMES_WITH_DATA = /^(?:https?|mailto|data):/i;

function isSafeUrl(raw: string, allowData: boolean): boolean {
  const trimmed = raw.trim();
  // No scheme at all (a relative DokuWiki media path, the common case) -
  // nothing to exploit, always safe.
  if (!HAS_SCHEME.test(trimmed)) return true;
  return (allowData ? SAFE_SCHEMES_WITH_DATA : SAFE_SCHEMES_NO_DATA).test(
    trimmed,
  );
}

// `srcset`'s value is a comma-separated list of "url descriptor" pairs -
// every candidate URL must pass the same check as `src` (images, so the
// `data:` scheme is allowed same as src/full-src), or the whole
// attribute is dropped, matching syntax.php's own all-or-nothing rule.
function isSafeSrcset(raw: string): boolean {
  return raw
    .split(",")
    .map((candidate) => candidate.trim().split(/\s+/)[0] ?? "")
    .every((url) => isSafeUrl(url, true));
}

// Mirrors PHP's htmlspecialchars($value, ENT_QUOTES | ENT_SUBSTITUTE,
// 'UTF-8') - escapes both quote characters unconditionally (not just
// the one chosen as the delimiter) since that's what actually reaches
// the browser in real rendered wiki pages; order matters, `&` first so
// the entities this introduces aren't themselves re-escaped.
function htmlEscape(value: string): string {
  return value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#039;");
}

/**
 * Renders the real `<met-NAME ...></met-NAME>` custom-element HTML that
 * `syntax.php` would generate server-side from this wiki tag - always an
 * explicit open+close pair (DokuWiki's own single tag never becomes
 * self-closing/void HTML). Applies the same generic attribute-safety
 * filters and escaping syntax.php itself applies (see the comment above
 * `isSafeUrl`) so a value that DokuWiki would actually reject or escape
 * never appears here looking like it survived unchanged.
 */
export function toRawHtml(tag: ParsedWikiTag): ConversionResult {
  const tagName = `met-${tag.name}`;
  const parts: string[] = [];

  for (const [attrName, raw] of Object.entries(tag.attrs)) {
    if (attrName.startsWith("on")) continue;
    if (
      (attrName === "src" || attrName === "full-src") &&
      !isSafeUrl(raw, true)
    ) {
      continue;
    }
    if (attrName === "href" && !isSafeUrl(raw, false)) continue;
    if (attrName === "srcset" && !isSafeSrcset(raw)) continue;
    parts.push(`${attrName}="${htmlEscape(raw)}"`);
  }

  const code =
    parts.length === 0
      ? `<${tagName}></${tagName}>`
      : parts.length === 1
        ? `<${tagName} ${parts[0]}></${tagName}>`
        : `<${tagName}\n  ${parts.join("\n  ")}\n></${tagName}>`;

  return { code, warnings: [] };
}

function formatJsxStringProp(
  propName: string,
  value: string,
  warnings: string[],
): string {
  const hasDouble = value.includes('"');
  const hasSingle = value.includes("'");
  if (!hasDouble) return `${propName}="${value}"`;
  if (!hasSingle) return `${propName}='${value}'`;
  warnings.push(
    `"${propName}" contains both " and ' — rendered as a {"..."} JS expression instead of a plain string attribute.`,
  );
  const escaped = value.replaceAll("\\", "\\\\").replaceAll('"', '\\"');
  return `${propName}={"${escaped}"}`;
}

/**
 * Renders the equivalent self-closing React JSX call for this wiki tag,
 * matching the style already hand-written throughout this Storybook:
 * kebab-case attribute names become camelCase props, a bare/true boolean
 * becomes a bare JSX prop (false becomes an explicit `propName={false}`),
 * numbers become unquoted `{n}` expressions, and the `images` JSON prop
 * is reformatted as a real (pretty-printed) object/array literal - valid
 * JS even with quoted keys, so no unquoted-key rewrite is needed.
 */
export function toJsx(
  tag: ParsedWikiTag,
  schema: PropSchema,
  componentName: string,
): ConversionResult {
  const warnings: string[] = [];
  const lines: string[] = [];

  for (const [attrName, raw] of Object.entries(tag.attrs)) {
    const propName = kebabToCamel(attrName);
    const knownType = schema[propName];
    if (knownType === undefined) {
      warnings.push(
        `"${attrName}" isn't a recognized prop on <${componentName}> — check for a typo (shown here as a plain string).`,
      );
    }
    const type = knownType ?? "string";

    if (type === "boolean") {
      lines.push(parseBooleanAttrWord(raw) ? propName : `${propName}={false}`);
      continue;
    }

    if (type === "number") {
      const num = Number(raw);
      if (Number.isFinite(num)) {
        lines.push(`${propName}={${num}}`);
      } else {
        warnings.push(
          `"${attrName}" isn't a valid number ("${raw}") — shown as a raw string.`,
        );
        lines.push(`${propName}={"${raw}"}`);
      }
      continue;
    }

    if (type === "numberOrAuto") {
      // FigureGrid's columns specifically - a real prop-typed number for
      // the common numeric case (columns="2" -> columns={2}, matching
      // FigureGridProps' own `number | "auto"` type), the literal string
      // only for the one actual string value this prop accepts.
      if (raw.trim().toLowerCase() === "auto") {
        lines.push(`${propName}="auto"`);
        continue;
      }
      const num = Number(raw);
      if (Number.isFinite(num)) {
        lines.push(`${propName}={${num}}`);
      } else {
        warnings.push(
          `"${attrName}" isn't a valid number or "auto" ("${raw}") — shown as a raw string.`,
        );
        lines.push(`${propName}={"${raw}"}`);
      }
      continue;
    }

    if (type === "json") {
      try {
        const value: unknown = JSON.parse(raw);
        const pretty = JSON.stringify(value, null, 2).split("\n").join("\n  ");
        lines.push(`${propName}={${pretty}}`);
      } catch (err) {
        warnings.push(
          `"${attrName}" isn't valid JSON yet (${err instanceof Error ? err.message : String(err)}) — the React tab can't reformat it.`,
        );
        lines.push(`${propName}={/* invalid JSON */ ${JSON.stringify(raw)}}`);
      }
      continue;
    }

    lines.push(formatJsxStringProp(propName, raw, warnings));
  }

  const code =
    lines.length === 0
      ? `<${componentName} />`
      : `<${componentName}\n  ${lines.join("\n  ")}\n/>`;

  return { code, warnings };
}
