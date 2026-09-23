import type { TextProps } from "../components/text/Text";
import { defineComponentContract } from "./componentContract";

/**
 * The canonical machine-readable contract for `<met-text>` - a small,
 * general-purpose wrapper for applying pure-CSS text manipulations
 * (`text-align`, `text-wrap`, `text-transform`, ...) to whatever flow
 * content it surrounds, without needing a dedicated component for each
 * one. Every prop is a no-op when absent - an unadorned `<met text>`
 * produces zero visual difference from its own content rendered bare.
 *
 * `content: "flow"` / `paragraph: "stack"` - identical shape to
 * `tab.contract.ts` (see that file's own comment for the full mechanism):
 * this needs to wrap either a single short inline phrase or a whole
 * paragraph (or several), and genuinely nest other met-components (so it
 * composes inside a `<met-tab>` panel, per this component's own
 * motivating request), not just capture atomic rich text. No
 * `allowedChildren` for the same reason `tab.contract.ts` has none -
 * "flow" content admits every manifest-declared met-component generally.
 */
export const textContract = defineComponentContract<TextProps>()({
  name: "text",
  tag: "met-text",
  dokuwiki: {
    content: "flow",
    paragraph: "stack",
  },
  props: {
    justify: {
      attribute: "justify",
      kind: "boolean",
      default: false,
      configurableDefault: false,
      inheritable: false,
      security: "none",
      description:
        'Shorthand for `align="justify"`. If both are set, `align` wins.',
    },
    align: {
      attribute: "align",
      kind: "enum",
      values: ["start", "end", "left", "right", "center", "justify"],
      configurableDefault: false,
      inheritable: false,
      security: "none",
      description: "Sets the CSS `text-align` value on the wrapped content.",
    },
    wrap: {
      attribute: "wrap",
      kind: "enum",
      values: ["wrap", "nowrap", "balance", "pretty", "stable"],
      configurableDefault: false,
      inheritable: false,
      security: "none",
      description: "Sets the CSS `text-wrap` value on the wrapped content.",
    },
    case: {
      attribute: "case",
      kind: "enum",
      values: ["upper", "lower", "title"],
      configurableDefault: false,
      inheritable: false,
      security: "none",
      description:
        "Sets the CSS `text-transform` value on the wrapped content (`upper` -> `uppercase`, `lower` -> `lowercase`, `title` -> `capitalize`).",
    },
  },
});
