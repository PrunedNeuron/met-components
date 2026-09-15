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
  },
  events: [
    {
      name: "met-math-error",
      description: "Fired when the LaTeX engine fails to render `tex`.",
      detail: "{ message: string }",
    },
  ],
});
