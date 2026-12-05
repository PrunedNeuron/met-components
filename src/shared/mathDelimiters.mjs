/**
 * Which text counts as delimited math (`$…$`, `$$…$$`, `\(…\)`, `\[…\]`,
 * `\begin{equation}…`) in component body content. One grammar, used by:
 *   - the DokuWiki plugin (syntax/mathdelim.php, through
 *     metcomponents_component_manifest::MATH_DELIMITERS, which
 *     mathDelimiters.test.ts checks is the same list of patterns);
 *   - the client-side scanner for content that never went through PHP
 *     (delimiterMath.ts);
 *   - the build-time pre-render (scripts/prerender-math.mjs);
 *   - mightContainMath(), which decides whether a caption loads the engine.
 *
 * `$` follows pandoc's rule so prices are not math: the opening `$` is
 * followed by a non-space, the closing `$` is preceded by a non-space and
 * not followed by a digit, and `\$` is a literal dollar. "costs $5 and $10"
 * has no math; "$x$ and $5$" has two expressions.
 *
 * The sources are written so PCRE (DokuWiki's lexer) and JavaScript read
 * them the same way: no named groups, no backreferences, `[\s\S]` instead
 * of a dot.
 */

/** Display environments recognised outside `$$…$$`, starred forms too. */
export const DISPLAY_ENVIRONMENTS = Object.freeze([
  "equation",
  "align",
  "gather",
  "multline",
  "flalign",
  "alignat",
  "eqnarray",
  "displaymath",
]);

/**
 * @typedef {{ source: string, display: boolean, strip: number }} DelimiterPattern
 * `strip` is how many characters the delimiters take at each end; 0 keeps
 * the whole match (an environment is its own TeX).
 */

/** @type {readonly DelimiterPattern[]} In priority order. */
export const DELIMITER_PATTERNS = Object.freeze([
  { source: String.raw`\$\$(?!\$)[\s\S]+?\$\$`, display: true, strip: 2 },
  {
    source: String.raw`(?<!\\)\\\[[\s\S]+?\\\]`,
    display: true,
    strip: 2,
  },
  {
    source: String.raw`(?<!\\)\\\([\s\S]+?\\\)`,
    display: false,
    strip: 2,
  },
  ...DISPLAY_ENVIRONMENTS.flatMap((name) =>
    [name, `${name}\\*`].map((env) => ({
      source: String.raw`\\begin\{${env}\}[\s\S]*?\\end\{${env}\}`,
      display: true,
      strip: 0,
    })),
  ),
  {
    source: String.raw`(?<![\\$])\$(?![\s$])(?:\\[^\n]|[^$\\\n])+?(?<!\s)\$(?![\d$])`,
    display: false,
    strip: 1,
  },
]);

const COMBINED = new RegExp(
  DELIMITER_PATTERNS.map(({ source }) => `(${source})`).join("|"),
  "g",
);

/** Cheap pre-check: no `$` and no backslash means no math. */
const ANY_DELIMITER = /[$\\]/;

/**
 * @typedef {{ start: number, end: number, tex: string, display: boolean }} DelimitedMath
 */

/**
 * Every delimited expression in `text`, left to right.
 * @param {string} text
 * @returns {DelimitedMath[]}
 */
export function findDelimitedMath(text) {
  if (!ANY_DELIMITER.test(text)) return [];
  /** @type {DelimitedMath[]} */
  const found = [];
  COMBINED.lastIndex = 0;
  for (const match of text.matchAll(COMBINED)) {
    const index = match.slice(1).findIndex((group) => group !== undefined);
    const pattern = DELIMITER_PATTERNS[index];
    if (!pattern) continue;
    const raw = match[0];
    // HTML whitespace only, like the plugin's trimHtmlSpace(): the same
    // TeX on both sides keys the same pre-rendered entry.
    const tex = (
      pattern.strip ? raw.slice(pattern.strip, -pattern.strip) : raw
    ).replace(/^[\t\n\f\r ]+|[\t\n\f\r ]+$/g, "");
    if (tex === "") continue;
    const start = match.index ?? 0;
    found.push({
      start,
      end: start + raw.length,
      tex,
      display: pattern.display,
    });
  }
  return found;
}

/**
 * Whether `text` holds at least one delimited expression.
 * @param {string} text
 */
export function hasDelimitedMath(text) {
  return findDelimitedMath(text).length > 0;
}
