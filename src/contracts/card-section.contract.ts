import type { CardSectionProps } from "../components/card-section/CardSection";
import { defineComponentContract } from "./componentContract";

/**
 * `<met-card-section>` - one vertically-alignable content track inside a
 * `<met-card>`. `content: "flow"` / `paragraph: "stack"` - identical
 * shape to `tab.contract.ts`/`text.contract.ts`/`reference.contract.ts`
 * (see any of their own comments for the full mechanism): a section must
 * admit genuine DokuWiki document flow (prose, lists, links) freely
 * interleaved with nested met-components, not a curated list - the same
 * reasoning that makes a tab panel or a bibliography entry body "flow"
 * rather than "rich" (HTML-only, never nested components) or
 * "components" (curated children only, no free-form prose).
 *
 * Implemented via `defineMetElement` (a real Shadow DOM component, like
 * `met-reference`), not a light element - see `Reference.tsx`'s own
 * `<slot />` precedent. Authored flow content projects through the
 * default slot; the `metadata` variant additionally renders a real
 * Shadow-DOM `part="label"` element, with a CSS `:not(:defined)`
 * pseudo-element fallback (declared in the injected global stylesheet,
 * never in this contract) for the pre-upgrade/no-JS state only.
 */
export const cardSectionContract = defineComponentContract<CardSectionProps>()({
  name: "card-section",
  tag: "met-card-section",
  dokuwiki: { content: "flow", paragraph: "stack" },
  props: {
    variant: {
      attribute: "variant",
      kind: "enum",
      values: [
        "default",
        "metadata",
        "emphasis",
        "tags",
        "quote",
        "stats",
        "actions",
      ],
      default: "default",
      configurableDefault: false,
      inheritable: false,
      security: "none",
      description:
        '"default": genuine flow content, rendered as authored. "metadata": a generic two-column label/value treatment (see `label`). "emphasis": a restrained visual emphasis treatment. "tags": a list rendered as wrapping pills. "quote": a pull-quote (rendered in a real blockquote). "stats": a list of figures, each item a big number over its label (`<li><strong>42</strong> papers</li>`). "actions": links/buttons laid out as a wrapping row.',
    },
    label: {
      attribute: "label",
      kind: "string",
      configurableDefault: false,
      inheritable: false,
      security: "plain-text",
      description:
        'The metadata label text. Only meaningful with variant="metadata". Not a special Card prop elsewhere in this system - purely this section\'s own authored label.',
    },
    labelWidth: {
      attribute: "label-width",
      kind: "string",
      configurableDefault: true,
      inheritable: false,
      security: "none",
      description:
        'Label column width (any CSS length, e.g. "90px"). Only meaningful with variant="metadata".',
    },
    labelAlign: {
      attribute: "label-align",
      kind: "enum",
      values: ["left", "right"],
      default: "left",
      configurableDefault: true,
      inheritable: false,
      security: "none",
      description:
        'Label text alignment within its column. Only meaningful with variant="metadata".',
    },
  },
  slots: [
    {
      name: "",
      description: "Authored flow content for this section's value.",
    },
  ],
  cssParts: [
    { name: "section", description: "The section's own outer element." },
    {
      name: "label",
      description:
        'The metadata label, present only with variant="metadata" and a label set.',
    },
    {
      name: "value",
      description: "The wrapper around the authored/slotted content.",
    },
  ],
  cssProperties: [
    {
      name: "--met-card-section-label-width",
      description:
        "Metadata label column width. The `label-width` prop sets this inline and wins over a stylesheet value.",
      default: "90px",
    },
    {
      name: "--met-card-section-column-gap",
      description: "Gap between the metadata label and value columns.",
      default: "12px",
    },
    {
      name: "--met-card-section-font-size",
      description: "Metadata variant font size.",
      default: "0.875rem",
    },
  ],
});
