#!/usr/bin/env node
/**
 * Generates dokuwiki-plugin/metcomponents/inc/tabs-preview.css: the tab
 * strip rules of src/components/tabs/Tabs.css, rewritten for the
 * server-rendered preview strip (component.php tabsPreviewHtml) in the
 * light DOM.
 *
 * The preview carries the same classes and data attributes the enhanced
 * strip renders (`.met-tabs__bar > .met-tabs__scroller >
 * .met-tabs__tablist[data-variant] > .met-tabs__tab`), so every variant,
 * size, density and alignment looks the same before and after the
 * component upgrades. The rules come from one source, so they can't drift.
 *
 * Rewrites, inside `@scope (met-tabs[data-met-preview]:not([data-enhanced]))`:
 *   - `:host` custom properties -> `:where(:scope)` (zero specificity, so a
 *     page's own `met-tabs { --met-tabs-... }` override still wins);
 *   - `:host(X) sel` -> `:scope:is(X) sel`;
 *   - `.met-tabs__wrapper[data-orientation=...] sel` ->
 *     `:scope[data-met-orientation=...] sel`;
 *   - `[aria-selected="true"]` also matches `[data-active]`, `:disabled`
 *     also `[data-disabled]` (the preview uses links, not buttons).
 * Dropped: panels (`::slotted`), the dock, edge controls, the overflow
 * menu, panel transitions, animations and keyframes - the preview is a
 * still strip; tabs.css owns panel visibility.
 *
 * Usage: node scripts/generate-tabs-preview-css.mjs [--check]
 */
import { readFileSync, writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const SOURCE = resolve(ROOT, "src/components/tabs/Tabs.css");
const TOKENS = resolve(ROOT, "src/shared/generated-tokens.css");
const OUT = resolve(ROOT, "dokuwiki-plugin/metcomponents/inc/tabs-preview.css");

const SCOPE =
  "met-tabs[data-met-preview]:not([data-enhanced], [data-met-unenhanced])";

/**
 * @typedef {{ type: "rule", prelude: string, body: string }} RuleNode
 * @typedef {{ type: "at", prelude: string, children: CssNode[] }} AtNode
 * @typedef {RuleNode | AtNode} CssNode
 */

/** Parse CSS into a tree of rules and block at-rules.
 * @param {string} source
 * @returns {CssNode[]} */
function parse(source) {
  const css = source.replace(/\/\*[\s\S]*?\*\//g, "");
  let i = 0;
  /** @returns {CssNode[]} */
  function block() {
    /** @type {CssNode[]} */
    const nodes = [];
    let buf = "";
    while (i < css.length) {
      const ch = css[i];
      if (ch === '"' || ch === "'") {
        const end = css.indexOf(ch, i + 1);
        buf += css.slice(i, end + 1);
        i = end + 1;
        continue;
      }
      if (ch === "{") {
        i++;
        const prelude = buf.trim();
        buf = "";
        if (
          prelude.startsWith("@") &&
          !/^@(font-face|property|keyframes|page)/.test(prelude) &&
          !prelude.startsWith("@keyframes")
        ) {
          nodes.push({ type: "at", prelude, children: block() });
        } else if (
          prelude.startsWith("@keyframes") ||
          prelude.startsWith("@property")
        ) {
          skip();
        } else {
          nodes.push({ type: "rule", prelude, body: declarations() });
        }
        continue;
      }
      if (ch === "}") {
        i++;
        return nodes;
      }
      if (ch === ";") {
        buf = ""; // @import and similar statements
        i++;
        continue;
      }
      buf += ch;
      i++;
    }
    return nodes;
  }
  function skip() {
    let depth = 1;
    while (i < css.length && depth > 0) {
      if (css[i] === "{") depth++;
      else if (css[i] === "}") depth--;
      i++;
    }
  }
  function declarations() {
    let depth = 1;
    const start = i;
    while (i < css.length && depth > 0) {
      if (css[i] === "{") depth++;
      else if (css[i] === "}") depth--;
      i++;
    }
    return css.slice(start, i - 1).trim();
  }
  return block();
}

const DROP =
  /::slotted|__dock|__edge|__indicator|__hover|data-indicator|data-hover|__more|__menu|data-menu|data-docked|data-dockable|data-sticky|data-transition|data-direction|data-edge-to-edge|::-webkit-scrollbar|__panel/;

/** @param {string} prelude */
function splitSelectors(prelude) {
  /** @type {string[]} */
  const parts = [];
  let depth = 0;
  let buf = "";
  for (const ch of prelude) {
    if (ch === "(") depth++;
    if (ch === ")") depth--;
    if (ch === "," && depth === 0) {
      parts.push(buf.trim());
      buf = "";
    } else buf += ch;
  }
  if (buf.trim()) parts.push(buf.trim());
  return parts;
}

/** @param {string} selector @returns {string | null} */
function mapSelector(selector) {
  if (DROP.test(selector)) return null;
  let s = selector.replace(/\s+/g, " ");
  if (s === ":host") return ":where(:scope)";
  s = s.replace(/:host\(([^()]*(?:\([^()]*\))?[^()]*)\)/g, ":scope:is($1)");
  if (/:host/.test(s)) return null;
  s = s.replace(
    /\.met-tabs__wrapper\[data-orientation=("?)(\w+)\1\]/g,
    ':scope[data-met-orientation="$2"]',
  );
  s = s.replace(
    /\.met-tabs__wrapper\[data-orientation\]/g,
    ":scope[data-met-orientation]",
  );
  s = s.replace(/\[data-rtl\]/g, ":dir(rtl)");
  // The wrapper box itself is the host's layout - tabs.css owns that.
  if (/\.met-tabs__wrapper/.test(s)) {
    s = s.replace(/\.met-tabs__wrapper/g, ":scope");
  }
  if (/^:scope(\[[^\]]*\]|:is\([^)]*\)|:dir\(\w+\))*$/.test(s)) return null;
  s = s.replace(
    /\[aria-selected="true"\]/g,
    ':is([aria-selected="true"], [data-active])',
  );
  s = s.replace(/\[aria-selected="false"\]/g, ":not([data-active])");
  s = s.replace(/:disabled/g, ":is(:disabled, [data-disabled])");
  return s;
}

/** @param {string} body @param {boolean} keepOnlyCustom */
function stripDeclarations(body, keepOnlyCustom) {
  return body
    .split(/;(?![^(]*\))/)
    .map((d) => d.trim())
    .filter(Boolean)
    .filter((d) => !/^(animation|will-change|view-transition)/.test(d))
    .filter(
      (d) => !keepOnlyCustom || d.startsWith("--") || d.startsWith("container"),
    )
    .map((d) => `${d};`);
}

/** @param {CssNode[]} nodes @param {string} indent @returns {string[]} */
function emit(nodes, indent) {
  /** @type {string[]} */
  const out = [];
  for (const node of nodes) {
    if (node.type === "at") {
      if (/^@(media print|import|layer)/.test(node.prelude)) continue;
      const inner = emit(node.children, `${indent}  `);
      if (inner.length)
        out.push(`${indent}${node.prelude} {`, ...inner, `${indent}}`);
      continue;
    }
    const selectors = splitSelectors(node.prelude)
      .map(mapSelector)
      .filter(Boolean);
    if (!selectors.length) continue;
    const hostOnly = selectors.every((s) => s === ":where(:scope)");
    const decls = stripDeclarations(node.body, hostOnly);
    if (!decls.length) continue;
    out.push(
      `${indent}${selectors.join(`,\n${indent}`)} {`,
      ...decls.map((d) => `${indent}  ${d}`),
      `${indent}}`,
    );
  }
  return out;
}

const source = readFileSync(TOKENS, "utf8") + readFileSync(SOURCE, "utf8");
const body = emit(parse(source), "  ");
const css = `/* AUTO-GENERATED by scripts/generate-tabs-preview-css.mjs from
   src/components/tabs/Tabs.css - do not hand-edit. The pre-upgrade tab
   strip, styled by the very rules the enhanced strip uses. */
@scope (${SCOPE}) {
${body.join("\n")}
}
`;

if (process.argv.includes("--check")) {
  let current = "";
  try {
    current = readFileSync(OUT, "utf8");
  } catch {}
  if (current !== css) {
    console.error(
      "generate-tabs-preview-css: tabs-preview.css is stale - run node scripts/generate-tabs-preview-css.mjs",
    );
    process.exit(1);
  }
  console.log("generate-tabs-preview-css: tabs-preview.css is current");
} else {
  writeFileSync(OUT, css);
  console.log(`generate-tabs-preview-css: wrote ${OUT} (${body.length} lines)`);
}
