/**
 * Pure TeX-source helpers with no MathJax dependency, safe to import from
 * always-loaded code (Math.tsx) and from Node scripts alike.
 */

/**
 * The document id of an equation label (or of an unlabelled equation's
 * number): `\label{Energy cons.}` -> `eq-energy-cons`. Equation ids live
 * on the light-DOM <met-math> host, so `#eq-...` links and <met-xref
 * target="eq-..."> reach them from anywhere on the page.
 *
 * @param {string} label
 */
export function equationId(label) {
  const slug = label
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
  return `eq-${slug || "x"}`;
}

/**
 * Whether `tex` (display or not) takes part in page-wide numbering under
 * `numbering`: it declares or references a label, carries an explicit
 * \tag, or (display math) uses an environment that numbers itself.
 *
 * @param {string} tex
 * @param {boolean} display
 * @param {"none" | "ams" | "all"} numbering
 */
export function usesNumbering(tex, display, numbering) {
  if (numbering === "none") return false;
  if (/\\(?:label|eqref|ref|tag)(?![a-zA-Z])/.test(tex)) return true;
  if (!display) return false;
  if (numbering === "all") return true;
  return /\\begin\s*\{(?:equation|align|gather|multline|flalign|alignat|xalignat|xxalignat)\}/.test(
    tex,
  );
}
