/**
 * How each met-components attribute is written in React 19 JSX - derived
 * from the contracts and from measured React 19 + adapter behavior, not
 * assumed.
 *
 * Facts this relies on (pinned by tests/browser/react-binding.spec.ts,
 * which renders every form against the real bundle with the element
 * registered BEFORE and AFTER React's first render):
 *
 * - React 19 writes a custom-element prop as a PROPERTY when
 *   `name in element`, otherwise as an ATTRIBUTE (`true` -> `""`, `false`
 *   -> attribute removed, objects -> `"[object Object]"`).
 * - met-components define their camelCase accessors per instance at
 *   upgrade. A kebab-case attribute name (`caption-align`) is therefore
 *   never a property and always takes the attribute path; a single-word
 *   name (`lightbox`, `images`) takes the attribute path before upgrade
 *   and the property path after.
 * - With met-components' lazy loader a tag is only defined once an
 *   instance is in the DOM, so React's first render is usually BEFORE
 *   upgrade, later ones (or other instances) AFTER.
 * - Property setters coerce strings exactly like attribute values
 *   (`coerceAssignedValue`), so a string form behaves identically on both
 *   paths.
 *
 * Resulting, order-independent forms:
 *
 * | kind          | JSX                              | why                                                    |
 * | ------------- | -------------------------------- | ------------------------------------------------------ |
 * | string / enum | `name="value"`                   | same on both paths                                     |
 * | number        | `name={420}`                     | attribute `"420"` / property `420` - both parse to 420 |
 * | numberOrAuto  | `name={2}` / `name="auto"`       | as number / string                                     |
 * | boolean true  | `name`                           | attribute `""` / property `true`                       |
 * | boolean false | `name="false"`                   | `{false}` would REMOVE the attribute before upgrade    |
 * | json          | `name={JSON.stringify(value)}`   | an object would become `"[object Object]"` pre-upgrade |
 */

import type {
  PropCoercion,
  PropContractEntry,
} from "../../../contracts/componentContract";
import { boolAttr } from "./attrs";

export type JsxAttr = { code: string; warning?: string };

/**
 * Attribute names React 19 reserves for itself (`ref`, `key`) can never
 * reach an element under their own spelling - `<met-cite ref="x">` is a
 * React ref, and a string ref makes React throw. HTML attribute names are
 * case-insensitive (`setAttribute` lowercases them on HTML elements) while
 * React's reserved names and the elements' properties are case-sensitive,
 * so the capitalized spelling is written as the intended attribute in
 * both registration orders (pinned by tests/browser/react-binding.spec.ts).
 */
const REACT_RESERVED = new Set(["ref", "key"]);

export function jsxAttributeName(attribute: string): string {
  return REACT_RESERVED.has(attribute)
    ? attribute[0]?.toUpperCase() + attribute.slice(1)
    : attribute;
}

/** A JS string literal / JSX attribute string for a value. */
export function jsxString(name: string, value: string): string {
  // JSX attribute strings decode HTML entities and cannot contain their
  // own quote, so anything beyond plain text becomes an expression.
  if (/^[^"&\n\\]*$/.test(value)) return `${name}="${value}"`;
  return `${name}={${JSON.stringify(value)}}`;
}

/** JSX for one met-component attribute, from its raw DokuWiki/HTML value. */
export function jsxAttrFor(
  attribute: string,
  raw: string,
  entry: PropContractEntry | undefined,
): JsxAttr {
  const name = jsxAttributeName(attribute);
  const kind: PropCoercion | undefined = entry?.kind;
  switch (kind) {
    case "boolean":
      return { code: boolAttr(raw) ? name : `${name}="false"` };
    case "number": {
      const n = Number.parseFloat(raw);
      if (raw.trim() !== "" && Number.isFinite(n) && String(n) === raw.trim()) {
        return { code: `${name}={${n}}` };
      }
      return {
        code: jsxString(name, raw),
        warning: `"${name}" is not a plain number ("${raw}") - kept as a string.`,
      };
    }
    case "numberOrAuto": {
      if (raw.trim().toLowerCase() === "auto")
        return { code: `${name}="auto"` };
      const n = Number.parseFloat(raw);
      if (Number.isFinite(n) && String(n) === raw.trim()) {
        return { code: `${name}={${n}}` };
      }
      return {
        code: jsxString(name, raw),
        warning: `"${name}" is not a number or "auto" ("${raw}") - kept as a string.`,
      };
    }
    case "json": {
      try {
        const value: unknown = JSON.parse(raw);
        const literal = JSON.stringify(value, null, 2);
        return { code: `${name}={JSON.stringify(${literal})}` };
      } catch (err) {
        return {
          code: jsxString(name, raw),
          warning: `"${name}" is not valid JSON (${err instanceof Error ? err.message : String(err)}).`,
        };
      }
    }
    default:
      return { code: jsxString(name, raw) };
  }
}

/** TypeScript type of an attribute in the generated JSX declaration. */
export function jsxAttributeType(entry: PropContractEntry): string {
  if (entry.jsxType) return entry.jsxType;
  switch (entry.kind) {
    case "boolean":
      // `true` (a bare attribute) or the strings "true" / "false". Not the
      // boolean `false`: React removes the attribute for it while the
      // element is not yet upgraded (the default applies) but assigns the
      // property once it is, so `{false}` would depend on load order.
      return 'true | "true" | "false"';
    case "number":
      // biome-ignore lint/suspicious/noTemplateCurlyInString: a TypeScript template literal TYPE, emitted as declaration text.
      return "number | `${number}`";
    case "numberOrAuto":
      // biome-ignore lint/suspicious/noTemplateCurlyInString: a TypeScript template literal TYPE, emitted as declaration text.
      return 'number | `${number}` | "auto"';
    case "json":
      // A JSON string - see the module comment for why not an object.
      return "string";
    case "enum":
      return (
        (entry.values ?? [])
          .map((v) => JSON.stringify(String(v)))
          .join(" | ") || "string"
      );
    default:
      return "string";
  }
}
