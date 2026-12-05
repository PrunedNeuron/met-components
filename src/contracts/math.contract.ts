import type { MathProps } from "../components/math/Math";
import { defineComponentContract } from "./componentContract";

/**
 * The canonical machine-readable contract for `<met-math>`/`<wiki-math>`.
 *
 * `dokuwiki.paragraph: "normal"` (not `"block"`) regardless of `display`
 * - see design.md §5: autonomous custom elements are both flow content
 * and phrasing content in the HTML Living Standard, so `<met-math>` is
 * valid inside a paragraph even when `display` renders it visually as a
 * centered block. `display` is a visual mode, not a DokuWiki
 * parser-structure switch.
 */
export const mathContract = defineComponentContract<MathProps>()({
  name: "math",
  tag: "met-math",
  aliases: ["wiki-math"],
  dokuwiki: {
    content: "leaf",
    paragraph: "normal",
  },
  props: {
    tex: {
      attribute: "tex",
      kind: "string",
      configurableDefault: false,
      inheritable: false,
      security: "plain-text",
      description: 'The LaTeX source to render, e.g. "E = mc^2".',
    },
    display: {
      attribute: "display",
      kind: "boolean",
      default: false,
      configurableDefault: true,
      inheritable: false,
      security: "none",
      description:
        "Renders as a centered, larger display-mode equation instead of inline math.",
    },
    tag: {
      attribute: "tag",
      kind: "string",
      configurableDefault: false,
      inheritable: false,
      security: "plain-text",
      description:
        'Equation label shown at the end of a display equation, e.g. "1" or "2a" (shorthand for `\\tag{...}`; ignored when the TeX already has a `\\tag`). Ignored for inline math.',
    },
    align: {
      attribute: "align",
      kind: "enum",
      values: ["start", "center", "end"],
      configurableDefault: true,
      inheritable: false,
      security: "none",
      description:
        "Horizontal alignment of a display equation. Default `center`. Inline math is unaffected.",
    },
    numbered: {
      attribute: "numbered",
      kind: "boolean",
      configurableDefault: false,
      inheritable: false,
      security: "none",
      description:
        "Display math only: `true` numbers this equation in the page-wide sequence (like LaTeX's `equation`), `false` keeps it unnumbered even inside a numbered environment. Unset follows the site's `math.numbering` setting (default `ams`: `equation`, `align`, `gather`... are numbered). Needs MathJax.",
    },
  },
  events: [
    {
      name: "met-math-error",
      description:
        'Fired when `tex` cannot be rendered: an engine failure, a TeX syntax mistake or an undefined command (MathJax draws both inline as well), or an equation label already used earlier on the page (`kind: "duplicate-label"`).',
      detail: '{ message: string; kind?: "duplicate-label" }',
    },
  ],
});
