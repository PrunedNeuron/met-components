import type { TabProps } from "../components/tab/Tab";
import { defineComponentContract } from "./componentContract";

/**
 * The canonical machine-readable contract for `<met-tab>` - the only
 * child `<met-tabs>` accepts (see `tabs.contract.ts`'s own
 * `allowedChildren`). Deliberately small: `id`/`label`/`disabled` only -
 * no per-tab colors, transitions, icons, badges, or closable state
 * (TABS.md §2's own "`<met-tab>` is deliberately small").
 *
 * `content: "flow"` / `paragraph: "stack"` - unlike a leaf, a components
 * container, or `<met-carousel-slide>`'s own atomic `"rich"` capture, a
 * tab panel needs genuine ordinary DokuWiki document flow (paragraphs,
 * headings, lists, links, tables, math) freely interleaved with nested
 * met-components (`<met figure>`, `<met figure-grid>`, ...) - see
 * `dokuwiki-plugin/metcomponents/syntax/flow.php`'s own extensive header
 * comment for the full mechanism and why `paragraph: "stack"` (not
 * `"block"`) is the empirically-confirmed correct choice here. No
 * `allowedChildren` - see `componentContract.ts`'s own comment on that
 * field: "flow" content admits every manifest-declared met-component
 * generally, not a curated per-consumer list.
 */
export const tabContract = defineComponentContract<TabProps>()({
  name: "tab",
  tag: "met-tab",
  dokuwiki: {
    content: "flow",
    paragraph: "stack",
  },
  props: {
    id: {
      // Native `Element.id` - not a custom-coerced property at all (see
      // `defineMetLightElement.ts`'s own comment), but still declared
      // here so the contract, and everything generated from it (the
      // DokuWiki manifest, Storybook controls, generated docs), fully
      // describes this component's real public authoring surface.
      attribute: "id",
      kind: "string",
      configurableDefault: false,
      inheritable: false,
      security: "plain-text",
      description:
        "Stable unique identifier. Required for normal enhanced behavior - deep links, the `active` prop, and `activate()` all address a tab by this id, never by its position, so reordering tabs never changes what they identify.",
    },
    label: {
      attribute: "label",
      kind: "string",
      configurableDefault: false,
      inheritable: false,
      security: "plain-text",
      description:
        "Required non-empty visible/plain-text navigation label, shown on this tab's own button and, before enhancement, as this panel's server-rendered fallback heading. A missing or whitespace-only label prevents the containing tab set from enhancing.",
    },
    disabled: {
      attribute: "disabled",
      kind: "boolean",
      default: false,
      configurableDefault: false,
      inheritable: false,
      security: "none",
      description:
        "Excludes this tab from selection - skipped by keyboard navigation, never chosen as a fallback active tab, and never activatable via the `active` property or `activate()`.",
    },
  },
});
