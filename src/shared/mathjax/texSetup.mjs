/**
 * The one TeX input configuration shared by the browser engine
 * (engine.ts) and the build-time pre-render (scripts/prerender-math.mjs),
 * so the MathML a crawler sees in server HTML is exactly what the page
 * renders. Plain JavaScript (with texSetup.d.mts types) so Node can run it
 * directly at build time without a TypeScript step.
 *
 * Also owns the MathML attribute allowlist: anything MathJax serialises is
 * re-checked against it before it is cached for server-side output.
 */
import "@mathjax/src/mjs/input/tex/base/BaseConfiguration.js";
import "@mathjax/src/mjs/input/tex/configmacros/ConfigMacrosConfiguration.js";
import "@mathjax/src/mjs/input/tex/newcommand/NewcommandConfiguration.js";
import { AmsTags } from "@mathjax/src/mjs/input/tex/ams/AmsConfiguration.js";
import { Configuration } from "@mathjax/src/mjs/input/tex/Configuration.js";
import {
  ConfigurationType,
  HandlerType,
} from "@mathjax/src/mjs/input/tex/HandlerTypes.js";
import { AllTags, TagsFactory } from "@mathjax/src/mjs/input/tex/Tags.js";
import { equationId } from "./mathSyntax.mjs";

/** Attribute marking an undefined control sequence in the output. */
export const UNDEFINED_ATTRIBUTE = "data-met-undefined";

/**
 * MathJax's noundefined behaviour (an unknown control sequence renders as
 * red text instead of failing the whole expression), plus a marker
 * attribute so callers can report it as an error: plain noundefined
 * produces no <merror>, so mistakes went unreported.
 *
 * @param {any} parser
 * @param {string} name
 */
function markUndefined(parser, name) {
  const text = parser.create("text", `\\${name}`);
  parser.Push(
    parser.create(
      "node",
      "mtext",
      [],
      { mathcolor: "red", [UNDEFINED_ATTRIBUTE]: name },
      text,
    ),
  );
}

Configuration.create("met-undefined", {
  [ConfigurationType.FALLBACK]: { [HandlerType.MACRO]: markUndefined },
  [ConfigurationType.PRIORITY]: 3,
});

/**
 * Always-loaded TeX packages: base (core TeX), ams (\mathbb, align-like
 * environments), newcommand (author macros), configmacros (site macros
 * from build.config.yaml), met-undefined (see above). Optional packages
 * register on demand, see optionalPackages.mjs.
 */
export const TEX_PACKAGES = Object.freeze([
  "base",
  "ams",
  "newcommand",
  "configmacros",
  "met-undefined",
]);

/**
 * Macros that can put arbitrary attributes (href, style, class, id) on the
 * output. `\mmlToken{mi}[href="javascript:..." style="..."]{x}` is part of
 * the base package; it is neutralised by redefining it as a macro that
 * swallows its first argument, so its remaining text renders literally.
 * The html, unicode and require packages that add \href/\class/\style/
 * \cssId/\unicode/\require are never loaded.
 */
const NEUTRALISED_MACROS = Object.freeze({
  mmlToken: ["", 1],
});

/**
 * Tag classes whose ids and link targets point at the host element ids
 * above instead of MathJax's default `mjx-eqn:...` ids, which live inside
 * a shadow root where no document fragment can reach them.
 *
 * @template {new (...args: any[]) => any} T
 * @param {T} Base
 */
const hostIdTags = (Base) =>
  class extends Base {
    /** @param {string} id */
    formatId(id) {
      return equationId(id);
    }
    /** @param {string} id */
    formatUrl(id) {
      return `#${id}`;
    }
  };

TagsFactory.add("met-ams", hostIdTags(AmsTags));
TagsFactory.add("met-all", hostIdTags(AllTags));

/** math.numbering -> TeX `tags` option. */
export const NUMBERING_TAGS = Object.freeze({
  none: "none",
  ams: "met-ams",
  all: "met-all",
});

/**
 * @param {{
 *   macros?: Record<string, string | [string, number]>,
 *   numbering?: "none" | "ams" | "all",
 * }} [config]
 */
export function texOptions(config = {}) {
  const numbering = config.numbering ?? "none";
  return {
    packages: [...TEX_PACKAGES],
    // Neutralised macros come last so a site macro can't re-enable them.
    macros: { ...(config.macros ?? {}), ...NEUTRALISED_MACROS },
    // Bounds author-defined macro recursion.
    maxMacros: 1000,
    tags: NUMBERING_TAGS[numbering],
    // Labels are pre-seeded page-wide before each render (so references
    // between separate <met-math> elements resolve); an equation's own
    // label is then already "known". Duplicates across elements are
    // reported by the page numbering registry instead.
    ignoreDuplicateLabels: numbering !== "none",
  };
}

/**
 * MathML Core elements (plus the MathML 3 presentation elements MathJax
 * emits) that may appear in pre-rendered output. Anything else rejects the
 * whole expression.
 */
export const MATHML_ELEMENTS = Object.freeze([
  "math",
  "annotation",
  "annotation-xml",
  "maction",
  "maligngroup",
  "malignmark",
  "menclose",
  "merror",
  "mfrac",
  "mglyph",
  "mi",
  "mlabeledtr",
  "mmultiscripts",
  "mn",
  "mo",
  "mover",
  "mpadded",
  "mphantom",
  "mprescripts",
  "mroot",
  "mrow",
  "ms",
  "mspace",
  "msqrt",
  "mstyle",
  "msub",
  "msubsup",
  "msup",
  "mtable",
  "mtd",
  "mtext",
  "mtr",
  "munder",
  "munderover",
  "none",
  "semantics",
]);

/**
 * Presentation attributes kept on pre-rendered MathML. Everything else
 * (href, style, class, id, data-*, on*) is removed. Values are restricted
 * to a conservative character set so no attribute can carry a URL scheme,
 * CSS or markup.
 */
export const MATHML_ATTRIBUTES = Object.freeze([
  "accent",
  "accentunder",
  "align",
  "columnalign",
  "columnlines",
  "columnspacing",
  "columnspan",
  "depth",
  "display",
  "displaystyle",
  "fence",
  "form",
  "frame",
  "height",
  "largeop",
  "linethickness",
  "lspace",
  "mathbackground",
  "mathcolor",
  "mathsize",
  "mathvariant",
  "maxsize",
  "minlabelspacing",
  "minsize",
  "movablelimits",
  "notation",
  "rowalign",
  "rowlines",
  "rowspacing",
  "rowspan",
  "rspace",
  "scriptlevel",
  "separator",
  "side",
  "stretchy",
  "symmetric",
  "voffset",
  "width",
  "xmlns",
]);

/** Allowed characters in a kept attribute value. */
export const MATHML_VALUE = /^[\w\s#.,%+\-()]*$/;
const XMLNS = "http://www.w3.org/1998/Math/MathML";

export { equationId, usesNumbering } from "./mathSyntax.mjs";

const ELEMENTS = new Set(MATHML_ELEMENTS);
const ATTRIBUTES = new Set(MATHML_ATTRIBUTES);

/**
 * Rebuilds serialised MathML keeping only allowlisted elements and
 * attributes. Returns null when the input contains an element outside the
 * allowlist, a comment/CDATA/processing instruction, or is not a single
 * `<math>` root. Text content is kept as serialised (MathJax already
 * escapes `<`, `>` and `&`).
 *
 * @param {string} mathml
 * @returns {string | null}
 */
export function sanitizeMathml(mathml) {
  const source = mathml.trim();
  if (!source.startsWith("<math") || /<[!?]/.test(source)) return null;
  const tag =
    /<(\/?)([a-zA-Z][\w-]*)((?:\s+[^\s=>/]+(?:\s*=\s*"[^"]*")?)*)\s*(\/?)>/g;
  let out = "";
  let last = 0;
  for (const match of source.matchAll(tag)) {
    const [whole, closing, rawName, rawAttrs, selfClosing] = match;
    const index = match.index ?? 0;
    const text = source.slice(last, index);
    if (/[<>]/.test(text)) return null;
    out += text.replace(/\s+/g, (ws) => (ws.includes("\n") ? "" : ws));
    last = index + whole.length;
    const name = rawName.toLowerCase();
    if (!ELEMENTS.has(name)) return null;
    if (closing) {
      out += `</${name}>`;
      continue;
    }
    let attrs = "";
    for (const [, attrName, value = ""] of rawAttrs.matchAll(
      /\s+([^\s=>/]+)(?:\s*=\s*"([^"]*)")?/g,
    )) {
      const key = attrName.toLowerCase();
      if (!ATTRIBUTES.has(key)) continue;
      if (key === "xmlns" ? value !== XMLNS : !MATHML_VALUE.test(value)) {
        continue;
      }
      attrs += ` ${key}="${value}"`;
    }
    out += `<${name}${attrs}${selfClosing ? " /" : ""}>`;
  }
  const rest = source.slice(last);
  if (rest.trim() !== "") return null;
  return out.endsWith("</math>") ? out : null;
}
