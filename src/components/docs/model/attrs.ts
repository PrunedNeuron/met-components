/**
 * Attribute-level helpers shared by the parser and the printers - direct
 * ports of `parseAttrs()` and the quoting rules of the DokuWiki plugin's
 * `inc/component.php`, so the browser docs layer reads and writes
 * attribute strings exactly as the PHP side does.
 */

/**
 * `parseAttrs()`: `name`, optional `="value"`/`='value'` (DOTALL), a bare
 * name becomes the literal string `"true"`, names are lowercased, a
 * repeated name keeps its first position but takes its last value (PHP
 * associative-array semantics, which JS objects share).
 */
// A quoted value may hold an inline `<met cite ref="...">` (a caption
// citing a reference): its own quotes do not end the value.
const ATTR_PATTERN =
  /([a-zA-Z][a-zA-Z0-9-]*)(?:\s*=\s*(?:"((?:[^"<]|<(?:met|wc)\s[^<>]*>|<(?!(?:met|wc)\s[^<>]*>))*)"|'((?:[^'<]|<(?:met|wc)\s[^<>]*>|<(?!(?:met|wc)\s[^<>]*>))*)'))?/g;

export function parseAttrs(raw: string): Record<string, string> {
  const result: Record<string, string> = {};
  for (const m of raw.matchAll(ATTR_PATTERN)) {
    const name = m[1]?.toLowerCase();
    if (!name) continue;
    result[name] = m[2] ?? m[3] ?? "true";
  }
  return result;
}

/**
 * The quote-aware tag token from every `syntax/*.php` pattern:
 * a `>` inside a quoted value never ends the tag, and neither do the
 * quotes of an inline `<met cite ...>` written inside one.
 */
export const TAG_TOKEN = `(?:[^'">]|"(?:[^"<]|<(?:met|wc)\\s[^<>]*>|<(?!(?:met|wc)\\s[^<>]*>))*"|'(?:[^'<]|<(?:met|wc)\\s[^<>]*>|<(?!(?:met|wc)\\s[^<>]*>))*')`;

export type AttrQuoteProblem = { attribute: string; message: string };

/**
 * Serializes one attribute for DokuWiki source. A value is wrapped in
 * double quotes unless it contains one, then in single quotes. A value
 * containing BOTH quote characters cannot be written in DokuWiki markup at
 * all (the PHP grammar has no escape mechanism, and entities are not
 * decoded - they would be escaped a second time), so it is reported
 * instead of silently mangled.
 */
export function formatWikiAttr(
  name: string,
  value: string,
): { text: string; problem?: AttrQuoteProblem } {
  if (!value.includes('"')) return { text: `${name}="${value}"` };
  if (!value.includes("'")) return { text: `${name}='${value}'` };
  return {
    text: `${name}="${value.replaceAll('"', "'")}"`,
    problem: {
      attribute: name,
      message: `"${name}" contains both ' and " - DokuWiki attribute syntax cannot express that value; one quote style was substituted.`,
    },
  };
}

/** PHP `htmlspecialchars($v, ENT_QUOTES | ENT_SUBSTITUTE | ENT_HTML401)`. */
export function hsc(value: string): string {
  return value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#039;");
}

/** Boolean attribute semantics shared by PHP (`boolAttr`) and the custom-element adapter (`propCoercion.ts`). */
export function boolAttr(value: string): boolean {
  return value === "" || /^[ty1-9]/i.test(value);
}

export function kebabToCamel(name: string): string {
  return name.replace(/-([a-z0-9])/g, (_, c: string) => c.toUpperCase());
}
