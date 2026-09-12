/**
 * Derives the raw-custom-element-HTML and React-JSX equivalents of a
 * single authored `<met NAME ...>`/`<wc NAME ...>` wiki-markup string -
 * the single source of truth for the CodeTabs component. Built on top of
 * wikiMarkupParser.ts's own `parseWikiMarkup` (reused as-is, not
 * reparsed) plus componentSchemas.ts's real prop-type tables, so the
 * generated code is only ever as accurate as the actual r2wc attribute
 * schema - never a hand-maintained second copy of it.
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

// Mirrors @r2wc/core's own boolean-attribute parser exactly (the
// underlying dependency's `transform.boolean.parse`), not a naive
// `=== "true"` check - the wiki parser normalizes a bare wiki boolean
// token to the literal string "true", but an author can also hand-write
// `lightbox="0"`/`lightbox="no"`, which @r2wc/core's own parser treats as
// false. Replicating this keeps the generated HTML/JSX truthful to what
// the real custom element will actually do with that exact attribute
// value, not just the common case.
const R2WC_TRUE = /^[ty1-9]/i;
function parseR2wcBoolean(raw: string): boolean {
  return R2WC_TRUE.test(raw);
}

// No existing kebab-case -> camelCase utility exists anywhere in src/ -
// @r2wc/core has an internal toCamelCase, but it's not exported from the
// package, so this is written fresh here.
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
    html: toRawHtml(parsed.tag, entry.propSchema),
    jsx: toJsx(parsed.tag, entry.propSchema, entry.reactComponentName),
  };
}

/**
 * Renders the real `<met-NAME ...></met-NAME>` custom-element HTML that
 * `syntax.php` would generate server-side from this wiki tag - always an
 * explicit open+close pair (DokuWiki's own single tag never becomes
 * self-closing/void HTML), with bare wiki-boolean tokens resolved to
 * `name="true"` (and omitted entirely when false) since a truly
 * presence-only boolean HTML attribute does NOT work against the real
 * @r2wc/core-wrapped element - see Introduction.mdx's "Naming: React
 * props vs. wiki attributes" section for why.
 */
export function toRawHtml(
  tag: ParsedWikiTag,
  schema: PropSchema,
): ConversionResult {
  const tagName = `met-${tag.name}`;
  const parts: string[] = [];

  for (const [attrName, raw] of Object.entries(tag.attrs)) {
    const propName = kebabToCamel(attrName);
    const type = schema[propName] ?? "string";

    if (type === "boolean") {
      if (parseR2wcBoolean(raw)) parts.push(`${attrName}="true"`);
      continue;
    }

    const hasDouble = raw.includes('"');
    const hasSingle = raw.includes("'");
    const quote = !hasDouble ? '"' : hasSingle ? '"' : "'";
    const value =
      quote === '"' && hasDouble ? raw.replaceAll('"', "&quot;") : raw;
    parts.push(`${attrName}=${quote}${value}${quote}`);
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
    const type = schema[propName] ?? "string";

    if (type === "boolean") {
      lines.push(parseR2wcBoolean(raw) ? propName : `${propName}={false}`);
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
