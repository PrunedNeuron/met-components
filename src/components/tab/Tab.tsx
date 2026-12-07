import type { TabIconName } from "../tabs/tabIconNames";
export type TabProps = {
  /** Stable unique identifier. Required for normal enhanced behavior - see `id`'s own contract entry. */
  id: string;
  /** Visible/plain-text navigation label. */
  label: string;
  /** Excludes this tab from selection (keyboard/pointer/API alike). */
  disabled?: boolean;
  /** Leaves this tab out entirely - no button, no panel (see the contract). */
  ignored?: boolean;
  /** Short badge shown after the label on the tab button (a count, "New", ...). */
  badge?: string;
  /** Tooltip/description for the tab button (`title` + `aria-description`). */
  hint?: string;
  /** Decorative icon before the label (one of `TAB_ICON_NAMES`). */
  icon?: TabIconName;
};

// `<met-tab>` is deliberately NOT registered through `defineMetElement`/a
// React component here - there is no `Tab` function to export.
//
// `defineMetElement.ts`'s constructor UNCONDITIONALLY attaches a shadow
// root (`options?.shadow ?? "open"` - there is no way to opt out). A
// "headless" component with no visible light-DOM children of its own
// could get away with this - its shadow root simply has no `<slot>`, and
// nothing is lost.
//
// `<met-tab>` is the opposite: its light-DOM children (the server-
// rendered fallback heading, the actual authored panel content -
// paragraphs, nested figures, MathJax/KaTeX state) ARE the entire point
// (TABS.md §5 - "never React-render scientific content"). If `<met-tab>`
// attached a shadow root with nothing projecting into it, those children
// would stop being part of the RENDERED tree the instant it upgrades -
// standard Shadow DOM behavior for an open root with no `<slot>` - a real
// visual regression exactly when JS successfully loads, which directly
// contradicts the progressive-enhancement guarantee (content must never
// look WORSE once script runs).
//
// `<met-tab>` is registered instead via
// `../../custom-elements/defineMetLightElement.ts` (see `Tab.element.ts`),
// a small, tightly-scoped helper with no shadow root and no rendering at
// all - only the same typed/coerced `label`/`disabled` accessor-property
// machinery every other component gets, for JS/programmatic authoring
// convenience. `<met-tabs>` (the parent) never reads these typed
// properties either, for the same reason `slide child registration` reads a
// slide's raw attributes instead of its typed properties: parent and
// child upgrade independently, and a not-yet-upgraded `<met-tab>` has no
// coerced properties yet.
