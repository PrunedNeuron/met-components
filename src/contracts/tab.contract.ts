import type { TabProps } from "../components/tab/Tab";
import { TAB_ICON_NAMES } from "../components/tabs/tabIconNames";
import { defineComponentContract } from "./componentContract";

/**
 * The canonical machine-readable contract for `<met-tab>` - the only
 * child `<met-tabs>` accepts (see `tabs.contract.ts`'s own
 * `allowedChildren`). Still deliberately small (TABS.md §2): identity
 * (`id`), naming (`label`), availability (`disabled` - visible but
 * greyed out; `ignored` - left out entirely), plus two purely
 * presentational, plain-text additions to the tab BUTTON only - `badge`
 * (a short count/marker), `hint` (a tooltip/description) and `icon` (one
 * of a small fixed set). No per-tab colors, transitions, or closable state; panel content and the
 * no-JS fallback heading are never affected by either addition.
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
    shortLabel: {
      attribute: "short-label",
      kind: "string",
      configurableDefault: false,
      inheritable: false,
      security: "plain-text",
      description:
        'Optional shorter text for this tab\'s button on a narrow tab strip (under 640px wide, e.g. a phone), such as `short-label="P1"` for `label="P1: QPE"`, so a row of long labels still fits. Only the strip changes: the tab\'s accessible name, its panel\'s name and its fallback heading stay the full `label`. Empty by default (the full label everywhere); empty/whitespace-only values are ignored.',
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
    ignored: {
      attribute: "ignored",
      kind: "boolean",
      default: false,
      configurableDefault: false,
      inheritable: false,
      security: "none",
      description:
        "Leaves this tab out completely, as if it were not written: no button in the tab strip, no panel, and (in DokuWiki) nothing in the page HTML at all - not its label, not its content, not its no-JavaScript heading - so search engines never see it either. Use it to park a draft or retired tab without deleting its content. Different from `disabled`, which keeps the tab visible but greyed out and unselectable. Removing `ignored` brings the tab back exactly as written. If ignoring tabs leaves fewer than two, the remaining content shows as an ordinary section without a tab strip.",
    },
    badge: {
      attribute: "badge",
      kind: "string",
      configurableDefault: false,
      inheritable: false,
      security: "plain-text",
      description:
        'Optional short badge shown after the label on this tab\'s button - a count (`badge="3"`), a status ("New", "Draft"), ... Plain text, styled as a small rounded chip (CSS part `tab-badge`, colors via `--met-tabs-badge-bg`/`--met-tabs-badge-color`). It is part of the button\'s accessible name (read as "Label 3"), so keep it short and meaningful. Shown in the pre-upgrade tab strip too; never added to the panel\'s no-JS fallback heading. Empty/whitespace-only values are ignored.',
    },
    hint: {
      attribute: "hint",
      kind: "string",
      configurableDefault: false,
      inheritable: false,
      security: "plain-text",
      description:
        "Optional supplementary description of this tab - shown as the button's native tooltip (`title`) and exposed to assistive technology as `aria-description`. Never required to understand the tab (tooltips are unavailable on touch); use it for extra context such as a date range or status. Empty/whitespace-only values are ignored.",
    },
    icon: {
      attribute: "icon",
      kind: "enum",
      values: TAB_ICON_NAMES,
      configurableDefault: false,
      inheritable: false,
      security: "none",
      description:
        "Optional icon shown before the label on this tab's button, from a small set named by meaning (`calendar`, `chart`, `data`, `document`, `people`, ...). Decorative only - hidden from assistive technology, so the label must still say everything. The pre-upgrade tab strip reserves its space, so the strip never shifts on upgrade. Unknown names show no icon.",
    },
  },
});
