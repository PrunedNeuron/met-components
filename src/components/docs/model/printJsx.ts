/**
 * Prints the compiled HTML AST as a React 19 component - the "React" tab.
 *
 * met-components are custom elements, not React components, and this
 * project publishes no React package: the supported React integration is
 * rendering the custom elements themselves in JSX, with the DokuWiki
 * plugin's `met-components.js` loader on the page and the generated
 * `met-components.d.ts` (JSX types for every tag, derived from the
 * contracts) in the TypeScript project. Every snippet this prints is
 * type-checked against that declaration and executed against the real
 * bundle in both registration orders (scripts/check-docs-examples.mjs,
 * tests/browser/react-snippets.spec.ts).
 *
 * The output is built from the SAME compiled AST as the HTML tab and the
 * live preview, so the element structure is identical - a composed Table
 * is a native `<table>` here too.
 */

import { componentInfo, nameForTag } from "./contractIndex";
import type { HElement, HNode } from "./hast";
import { isPhrasingTag, withParserImpliedElements } from "./hast";
import { jsxAttrFor, jsxString } from "./reactBinding";

/** HTML attribute -> React DOM prop name, for the native elements the compiler emits. */
const NATIVE_RENAMES: Record<string, string> = {
  class: "className",
  colspan: "colSpan",
  rowspan: "rowSpan",
  for: "htmlFor",
  tabindex: "tabIndex",
  srcset: "srcSet",
  fetchpriority: "fetchPriority",
};

export type JsxResult = { code: string; warnings: string[] };

function styleObject(style: string): string {
  const entries = style
    .split(";")
    .map((decl) => decl.trim())
    .filter(Boolean)
    .map((decl) => {
      const idx = decl.indexOf(":");
      const prop = decl.slice(0, idx).trim();
      const value = decl.slice(idx + 1).trim();
      const key = prop.startsWith("--")
        ? JSON.stringify(prop)
        : prop.replace(/-([a-z])/g, (_, c: string) => c.toUpperCase());
      return `${key}: ${JSON.stringify(value)}`;
    });
  // React's types know no custom properties.
  const cast = entries.some((e) => e.startsWith('"--'))
    ? " as React.CSSProperties"
    : "";
  return `{{ ${entries.join(", ")} }${cast}}`;
}

function jsxText(value: string): string {
  const collapsed = value.replace(/\s+/g, " ");
  if (collapsed.trim() === "") return collapsed === "" ? "" : '{" "}';
  if (/[{}<>&]/.test(collapsed) || /^ | $/.test(collapsed)) {
    return `{${JSON.stringify(collapsed)}}`;
  }
  return collapsed;
}

/** Valid on every element, and typed so (`HTMLAttributes`): the plugin writes them. */
const HTML_GLOBAL = new Set([
  "class",
  "dir",
  "hidden",
  "id",
  "lang",
  "role",
  "slot",
  "style",
  "tabindex",
  "title",
]);

class JsxPrinter {
  warnings: string[] = [];

  attrs(node: HElement): string[] {
    const name = nameForTag(node.tag);
    const info = name ? componentInfo(name) : undefined;
    return node.attrs.map(([attr, value]) => {
      // React takes an object, on custom elements too.
      if (attr === "style" && value !== null) {
        return `style=${styleObject(value)}`;
      }
      if (info) {
        const entry = info.byAttribute.get(attr)?.entry;
        if (!entry && !attr.includes("-") && !HTML_GLOBAL.has(attr)) {
          this.warnings.push(
            `"${attr}" is not an attribute of <${node.tag}> - the generated React types reject it (it is kept here so nothing is silently dropped).`,
          );
        }
        if (
          entry?.kind === "enum" &&
          entry.values?.length &&
          value !== null &&
          !entry.values.map(String).includes(value)
        ) {
          // A legacy value the element still accepts at runtime, but not
          // one of the contract's current values the types list.
          this.warnings.push(
            `${attr}="${value}" is not one of the current values (${entry.values.join(", ")}) - the element still accepts it, but the generated React types reject it.`,
          );
        }
        const out = jsxAttrFor(attr, value ?? "", entry);
        if (out.warning) this.warnings.push(out.warning);
        return out.code;
      }
      const prop = NATIVE_RENAMES[attr] ?? attr;
      if (value === null) return `${prop}=""`;
      if ((attr === "colspan" || attr === "rowspan") && /^\d+$/.test(value)) {
        return `${prop}={${value}}`;
      }
      return jsxString(prop, value);
    });
  }

  node(node: HNode, indent: string): string {
    if (node.type === "text") return jsxText(node.value);
    if (node.type === "comment")
      return `{/* ${node.value.replaceAll("*/", "* /")} */}`;
    const attrs = this.attrs(node);
    const open =
      attrs.length === 0
        ? `<${node.tag}`
        : attrs.length <= 2 &&
            attrs.join(" ").length < 70 &&
            !attrs.some((a) => a.includes("\n"))
          ? `<${node.tag} ${attrs.join(" ")}`
          : `<${node.tag}\n${attrs.map((a) => `${indent}  ${a.replaceAll("\n", `\n${indent}  `)}`).join("\n")}\n${indent}`;
    const children = node.children.filter(
      (c) =>
        !(
          c.type === "text" &&
          c.value.trim() === "" &&
          !this.inlineContext(node)
        ),
    );
    if (children.length === 0) {
      // Self-closing is valid JSX for any element, custom ones included.
      return `${open}${open.endsWith(`\n${indent}`) ? "" : " "}/>`;
    }
    if (this.inlineContext(node)) {
      const inner = children.map((c) => this.node(c, indent)).join("");
      return `${open}>${inner}</${node.tag}>`;
    }
    const childIndent = `${indent}  `;
    const inner = children
      .map((c) => `${childIndent}${this.node(c, childIndent)}`)
      .join("\n");
    return `${open}>\n${inner}\n${indent}</${node.tag}>`;
  }

  inlineContext(node: HElement): boolean {
    if (isPhrasingTag(node.tag)) return true;
    return (
      [
        "p",
        "td",
        "th",
        "li",
        "h1",
        "h2",
        "h3",
        "h4",
        "h5",
        "h6",
        "span",
      ].includes(node.tag) ||
      node.children.every(
        (c) =>
          c.type === "text" || (c.type === "element" && isPhrasingTag(c.tag)),
      )
    );
  }
}

export const REACT_SETUP_NOTE =
  "Renders the met-components custom elements. Needs the DokuWiki plugin's met-components.js on the page and met-components.d.ts (generated JSX types) in your TypeScript project.";

/** A complete, exported React component rendering the compiled HTML. */
export function printJsx(input: HNode[], componentName = "Example"): JsxResult {
  const printer = new JsxPrinter();
  // React creates exactly the elements it is given - the DOM the browser
  // builds from the HTML tab (implicit <tbody>) must be spelled out.
  const nodes = withParserImpliedElements(input);
  const roots = nodes.filter(
    (n) => !(n.type === "text" && n.value.trim() === ""),
  );
  const indent = roots.length > 1 ? "      " : "    ";
  const body = roots
    .map((n) => `${indent}${printer.node(n, indent)}`)
    .join("\n");
  const jsx =
    roots.length === 0
      ? "    null"
      : roots.length > 1
        ? `    <>\n${body}\n    </>`
        : body;
  const code = `export function ${componentName}() {\n  return (\n${jsx}\n  );\n}`;
  return { code, warnings: printer.warnings };
}
