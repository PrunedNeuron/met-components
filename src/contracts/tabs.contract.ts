import type { TabsProps } from "../components/tabs/Tabs";
import { defineComponentContract } from "./componentContract";

/**
 * The canonical machine-readable contract for `<met-tabs>` - a
 * progressively-enhanced, accessible tab system replacing the legacy
 * third-party `<tabs>`/`<pane>` DokuWiki markup (see TABS.md's full brief).
 * A brand-new component - no legacy `wiki-*` alias, since there is no
 * already-published markup using an old tag name to stay compatible with.
 *
 * `content: "components"` + `allowedChildren: ["tab"]`: `<met-tabs>` is a
 * container of nested `<met-tab>` children, tracked via a dedicated
 * children-discovery hook the same way `<met-slider>` tracks
 * `<met-slide>` (`shared/slide child registration`) - the same
 * `syntax/container.php` grammar Slider/FigureGrid already use, reused
 * completely unmodified here (see `dokuwiki-plugin/metcomponents/inc/
 * component.php`'s own dispatch table - "components"/"block" already maps
 * to `plugin_metcomponents_container`, nothing new needed for the parent
 * tag itself; only `<met-tab>`'s own body needed the new "flow" content
 * model - see `tab.contract.ts`).
 *
 * `active`/`label` are deliberately NOT `configurableDefault` - both are
 * inherently per-instance authoring choices (a specific tab id; a
 * specific accessible name), never something a site-wide `config.yaml`
 * override would sensibly set - matching slider's own `initialSlide`.
 * Every other prop here is a visual/behavioral default a site MAY want to
 * override globally, so all of them get `configurableDefault: true`
 * (`accent` included - a site may well want one brand color for every tab
 * strip).
 */
export const tabsContract = defineComponentContract<TabsProps>()({
  name: "tabs",
  tag: "met-tabs",
  dokuwiki: {
    content: "components",
    paragraph: "block",
    allowedChildren: ["tab"],
  },
  props: {
    label: {
      attribute: "label",
      kind: "string",
      configurableDefault: false,
      inheritable: false,
      security: "plain-text",
      description:
        'Accessible name for the tab list, e.g. "CORSIPP project reports". When omitted it is derived: "‹project title› – sections" inside a `<met-project>` with a title (its `<met-project-header>` heading, or the project\'s own leading heading), otherwise "Sections". Author one when the tabs are something more specific.',
    },
    active: {
      attribute: "active",
      kind: "string",
      configurableDefault: false,
      inheritable: false,
      security: "plain-text",
      description:
        "Stable id of the active tab. The first enabled tab is used when absent or invalid. Reordering tabs never changes what this identifies - identity here is always the tab's own `id`, never a zero-based position.",
    },
    activation: {
      attribute: "activation",
      kind: "enum",
      values: ["auto", "manual"],
      default: "auto",
      configurableDefault: true,
      inheritable: false,
      security: "none",
      description:
        'Whether keyboard focus movement between tabs immediately selects the focused tab ("auto" - the default, since every panel is already present and switching is effectively instantaneous) or requires `Enter`/`Space` to activate it ("manual").',
    },
    variant: {
      attribute: "variant",
      kind: "enum",
      values: [
        "soft",
        "underline",
        "minimal",
        "pill",
        "bordered",
        "legacy",
        "segmented",
        "enclosed",
        "solid",
        "overline",
        "glass",
        "floating",
        "ghost",
        "contained",
        "rail",
      ],
      default: "soft",
      configurableDefault: true,
      inheritable: false,
      security: "none",
      description:
        'Visual treatment: a soft accent-tinted active surface (the default), a traditional underline indicator, a restrained, mostly-typographic minimal treatment for embedded use, fully-rounded "pill" tabs, a bordered/boxed treatment where each tab carries its own outline, or "legacy" - compatibility styling matching the previous Bootswrapper/DokuWiki tab appearance while retaining modern met-tabs behavior and accessibility. Modern additions: "segmented" - an iOS-style segmented control (tabs sit on a rounded track, the active one is a raised chip); "enclosed" - folder/browser tabs whose active tab opens into the panel below; "solid" - the active tab filled with the accent color and white text; "overline" - an accent bar on the active tab\'s top edge (inline-start edge when vertical); "glass" - a frosted, translucent track for tabs placed over imagery or tinted surfaces; "floating" - tabs with no track or divider, the active one a raised, hairline-outlined chip; "ghost" - text-only tabs with a soft highlight that follows the pointer from tab to tab and a short accent line under the active label; "contained" - the whole strip in one outlined capsule with an accent-tinted active pill; "rail" - a full-length quiet track with a bold accent segment for the active tab. The filled and line variants move one indicator from tab to tab with a gentle spring (instant under reduced motion). Every variant keeps the same label font-weight active/inactive, so selection never shifts layout.',
    },
    orientation: {
      attribute: "orientation",
      kind: "enum",
      values: ["horizontal", "vertical"],
      default: "horizontal",
      configurableDefault: true,
      inheritable: false,
      security: "none",
      description:
        'Tab list axis. `"horizontal"` (the default) is a row above the panel content. `"vertical"` renders a side tab column (using CSS logical properties, so it sits at the correct physical edge in both LTR and RTL) with panel content beside it - Home/End still jump to the first/last enabled tab, but cross-tab arrow navigation uses `ArrowUp`/`ArrowDown` instead of `ArrowLeft`/`ArrowRight`, matching the WAI-ARIA Tabs pattern\'s own vertical-orientation guidance.',
    },
    fit: {
      attribute: "fit",
      kind: "enum",
      values: ["content", "fill"],
      default: "content",
      configurableDefault: true,
      inheritable: false,
      security: "none",
      description:
        "Intrinsic-width labels that do not evenly stretch across the row (the default), or tabs whose available width is divided sensibly among them.",
    },
    overflow: {
      attribute: "overflow",
      kind: "enum",
      values: ["scroll", "wrap", "menu"],
      default: "scroll",
      configurableDefault: true,
      inheritable: false,
      security: "none",
      description:
        'Narrow-space behavior for an overflowing tab strip: horizontal scrolling (the default - never a confusing multi-row wrap by default), an explicit wrapped layout, or `"menu"` - the strip still scrolls, and while it overflows a trailing "More" button opens a list of every tab (a native popover: keyboard navigable, Esc or a click outside closes it), so many tabs stay one tap away on a phone. A vertical column keeps its scroll chevrons.',
    },
    scrollControls: {
      attribute: "scroll-controls",
      kind: "enum",
      values: ["auto", "always", "never"],
      default: "auto",
      configurableDefault: true,
      inheritable: false,
      security: "none",
      description:
        'Whether subtle edge scroll buttons appear on an overflowing tab strip. `"auto"` (the default) shows them only when the strip genuinely overflows its available width.',
    },
    density: {
      attribute: "density",
      kind: "enum",
      values: ["auto", "compact", "comfortable"],
      aliases: { normal: "auto" },
      default: "auto",
      configurableDefault: true,
      inheritable: false,
      security: "none",
      description:
        'Spacing density. `"auto"` (the default) may adapt using this component\'s own container queries rather than the viewport.',
    },
    transition: {
      attribute: "transition",
      kind: "enum",
      values: ["none", "fade", "fade-up", "slide", "scale", "blur"],
      default: "slide",
      configurableDefault: true,
      inheritable: false,
      security: "none",
      description:
        'Panel entrance animation. `"slide"` (the default) is directional: the new panel slides in from the side of the tab that was selected (from the inline-end when moving forward, from the inline-start when moving back - mirrored automatically in right-to-left text). `"fade"` cross-fades, `"fade-up"` rises slightly while fading in, `"scale"` grows subtly from 98.5% while fading in, `"blur"` resolves from a soft blur, and `"none"` switches instantly. The panel already visible at first paint never animates. Always disabled under `prefers-reduced-motion: reduce`, regardless of this value. Never animates dynamic panel height, and a rapid tab change always supersedes any in-flight entrance cleanly.',
    },
    transitionDuration: {
      attribute: "transition-duration",
      kind: "number",
      default: 220,
      min: 0,
      configurableDefault: true,
      inheritable: false,
      security: "none",
      description:
        "Explicit panel-transition duration in milliseconds, overriding the built-in default.",
    },
    syncUrl: {
      attribute: "sync-url",
      kind: "boolean",
      default: true,
      configurableDefault: true,
      inheritable: false,
      security: "none",
      description:
        "Keeps the active tab, and any revealed descendant, reflected in the URL fragment. Direct programmatic activation still works when disabled - only tab-originated fragment writing/listening is affected.",
    },
    history: {
      attribute: "history",
      kind: "enum",
      values: ["replace", "push"],
      default: "replace",
      configurableDefault: true,
      inheritable: false,
      security: "none",
      description:
        'How tab-originated URL changes affect browser history. `"replace"` (the default) avoids an extra history entry for every casual click; `"push"` lets Back/Forward traverse selections. Never applies to a `hashchange`-originated activation.',
    },
    loop: {
      attribute: "loop",
      kind: "boolean",
      default: true,
      configurableDefault: true,
      inheritable: false,
      security: "none",
      description:
        "Whether arrow-key navigation wraps from the last enabled tab back to the first, and vice versa.",
    },
    align: {
      attribute: "align",
      kind: "enum",
      values: ["start", "center", "end"],
      default: "start",
      configurableDefault: true,
      inheritable: false,
      security: "none",
      description:
        'Where content-sized tabs sit along a horizontal tab strip: `"start"` (the default), `"center"`, or `"end"` (logical - mirrored in right-to-left text). Has no visible effect with `fit="fill"` (the tabs already span the row) or `orientation="vertical"`. An overflowing strip always scrolls from its start, so no tab ever becomes unreachable.',
    },
    size: {
      attribute: "size",
      kind: "enum",
      values: ["sm", "md", "lg"],
      default: "md",
      configurableDefault: true,
      inheritable: false,
      security: "none",
      description:
        'Tab label size. `"md"` (the default) inherits the surrounding text size exactly as before; `"sm"` is a compact 0.875em with slightly tighter padding (secondary or nested tab sets); `"lg"` is 1.0625em with roomier padding (prominent page-level navigation). Combines with `density`, and `--met-tabs-tab-font-size` overrides the size itself.',
    },
    sticky: {
      attribute: "sticky",
      kind: "enum",
      values: ["auto", "always", "none"],
      default: "always",
      // The former boolean spellings keep their meaning: a bare `sticky`
      // (`""` in HTML, `"true"` from the wiki syntax) pins always,
      // `sticky="false"` never pins.
      aliases: { "": "always", true: "always", false: "none" },
      configurableDefault: true,
      inheritable: false,
      security: "none",
      description:
        'Keeps the tabs reachable while the panels are read. The strip itself always stays where it is and scrolls away with the page; once it has, a compact docked bar - full viewport width, plain text tabs with an underline indicator, lined up with the text column - slides in below the site header, and slides away again when you scroll back up to the strip. `"auto"` offers the dock on narrower viewports (under 64rem) for every variant, and on wider viewports for every variant except `"legacy"` (which keeps its classic, unpinned behavior there); never in a short viewport (a phone held sideways, under 30rem tall). `"always"` (the default) offers it at every size; `"none"` never. A vertical column beside its panels simply stays in view instead. A nested tab set defaults to `"none"`. The bare/boolean form `sticky` means `"always"` and `sticky="false"` means `"none"`. Offset it below a fixed site header with `--met-tabs-sticky-top` - when a site lowers that offset (e.g. while its header slides away on scroll), the dock glides into the freed space. While the dock is offered the host publishes `--met-tabs-strip-height` so deep links and in-page jumps land below it.',
    },
    stickyVariant: {
      attribute: "sticky-variant",
      kind: "enum",
      values: ["frosted", "solid", "minimal", "floating", "compact", "inherit"],
      default: "frosted",
      configurableDefault: true,
      inheritable: false,
      security: "none",
      description:
        'The look of the docked bar `sticky` shows once the strip has scrolled away. `"frosted"` (the default): a translucent, blurred full-width bar with a hairline edge, a sliding accent underline and a thin reading-progress line. `"solid"`: the same bar, opaque. `"minimal"`: no backdrop or shadow, only a hairline - the page shows through. `"floating"`: a detached, rounded capsule centered below the site header, with a sliding pill. `"compact"`: a shorter, smaller bar for dense pages. `"inherit"`: the frosted bar with the indicator style of the strip\'s own `variant` (a pill for the filled variants, a line for the others). All of them follow `--met-tabs-sticky-top`, and the progress line, the edge fades and the slide are dropped under reduced motion.',
    },
    scrollOnChange: {
      attribute: "scroll-on-change",
      kind: "enum",
      values: ["auto", "never"],
      default: "auto",
      configurableDefault: true,
      inheritable: false,
      security: "none",
      description:
        'What happens to the page when a reader switches tabs while the strip is pinned (scrolled into a long panel). `"auto"` (the default) scrolls the new panel\'s start just below the strip, so reading continues from its beginning; `"never"` leaves the scroll position alone. Never applies to URL-, API- or citation-driven activations, or while the strip is not pinned.',
    },
    divider: {
      attribute: "divider",
      kind: "boolean",
      default: true,
      configurableDefault: true,
      inheritable: false,
      security: "none",
      description:
        'Whether the single divider line between the tab strip and the panels is drawn (the default). `divider="false"` removes it for a lighter, borderless look - e.g. when the surrounding layout already separates the two. Variants that never draw that line (`minimal`, `segmented`, `glass`) are unaffected.',
    },
    accent: {
      attribute: "accent",
      kind: "string",
      configurableDefault: true,
      inheritable: false,
      security: "plain-text",
      description:
        "Optional accent color for this tab strip only - any valid CSS color (`#0f766e`, `rebeccapurple`, `oklch(55% 0.15 160)`). Recolors the active/hover label, active background, indicator bar, solid fill and focus ring, deriving the same accessible shades the default palette uses; panel content is never recolored. Invalid values are ignored (the site accent applies). Pick a color dark enough for text - it is used for the active label.",
    },
    scrollActive: {
      attribute: "scroll-active",
      kind: "boolean",
      default: true,
      configurableDefault: true,
      inheritable: false,
      security: "none",
      description:
        "Keeps the active tab's own button scrolled into view whenever the tab strip is overflowing.",
    },
  },
  events: [
    {
      name: "met-tabs-change",
      description:
        "Fired whenever the active tab genuinely changes, by any means (pointer, keyboard, the `active` property, `activate()`, a URL/hash change, or a descendant reveal). Never fired for a no-op re-selection of the already-active tab.",
      detail:
        '{ active: string; previous?: string; source: "pointer" | "keyboard" | "url" | "api" | "reveal" }',
    },
  ],
  cssParts: [
    { name: "tablist", description: 'The `role="tablist"` bar itself.' },
    {
      name: "scroller",
      description:
        'The horizontally-scrollable wrapper around the tab buttons, present when `overflow="scroll"`.',
    },
    { name: "tab", description: "Any one tab button." },
    {
      name: "active-tab",
      description:
        "The currently active tab's own button, in addition to `tab`.",
    },
    {
      name: "scroll-start",
      description:
        "The edge scroll-back control, present only while the tab strip is scrolled away from its start.",
    },
    {
      name: "tab-badge",
      description:
        "A tab's own badge chip (present only for a `<met-tab>` with a `badge`).",
    },
    {
      name: "scroll-end",
      description:
        "The edge scroll-forward control, present only while the tab strip has more content past its end.",
    },
  ],
  cssProperties: [
    {
      name: "--met-tabs-gap",
      description: "Spacing between adjacent tab buttons.",
    },
    {
      name: "--met-tabs-padding-inline",
      description: "The tablist's own inline (horizontal) padding.",
    },
    {
      name: "--met-tabs-padding-block",
      description: "The tablist's own block (vertical) padding.",
    },
    {
      name: "--met-tabs-tab-radius",
      description: "Corner radius of a tab button.",
    },
    {
      name: "--met-tabs-tab-padding-inline",
      description: "A tab button's own inline (horizontal) padding.",
    },
    {
      name: "--met-tabs-tab-padding-block",
      description: "A tab button's own block (vertical) padding.",
    },
    {
      name: "--met-tabs-tab-font-weight",
      description:
        "Tab label font weight - deliberately identical active/inactive by default (TABS.md §8), so overriding it in only one state risks a text-width layout shift on selection.",
    },
    {
      name: "--met-tabs-tab-label-max-width",
      description:
        "Maximum width an individual tab label wraps within before that's exceeded (TABS.md §7 - normal labels stay one line regardless; this only ever engages for an exceptionally long one).",
    },
    { name: "--met-tabs-tab-color", description: "Inactive tab label color." },
    {
      name: "--met-tabs-tab-hover-color",
      description: "Tab label color on hover (not `disabled`).",
    },
    {
      name: "--met-tabs-tab-hover-bg",
      description:
        'Tab background color on hover (not `disabled`) - used by the `"soft"`/`"pill"`/`"bordered"` variants.',
    },
    {
      name: "--met-tabs-tab-active-color",
      description: "Active tab label color.",
    },
    {
      name: "--met-tabs-tab-active-bg",
      description:
        'Active tab background color - used by the `"soft"`/`"pill"`/`"bordered"` variants.',
    },
    {
      name: "--met-tabs-tab-border-color",
      description:
        'A tab button\'s own border color, in the `"bordered"` variant.',
    },
    {
      name: "--met-tabs-tab-border-width",
      description:
        'A tab button\'s own border width, in the `"bordered"` variant.',
    },
    {
      name: "--met-tabs-underline-thickness",
      description:
        'The indicator bar\'s own thickness, in the `"underline"` variant.',
    },
    {
      name: "--met-tabs-focus-ring-color",
      description:
        "Focus-visible outline color, on a tab button or edge control.",
    },
    {
      name: "--met-tabs-focus-ring-width",
      description: "Focus-visible outline width.",
    },
    {
      name: "--met-tabs-border-color",
      description:
        'The single divider line between the tablist and panel content (a bottom border in the default horizontal orientation, a side border in `orientation="vertical"`).',
    },
    {
      name: "--met-tabs-panel-gap",
      description:
        'Space between the tablist and the active panel\'s content (a block-axis gap in the default horizontal orientation, an inline-axis gap in `orientation="vertical"`).',
    },
    {
      name: "--met-tabs-transition-duration",
      description:
        "Panel entrance transition duration. Overridden per-instance by the `transition-duration` attribute when set.",
    },
    {
      name: "--met-tabs-transition-distance",
      description:
        "The small translate distance used by the `fade-up`/`slide` transitions.",
    },
    {
      name: "--met-tabs-transition-easing",
      description:
        "Panel entrance easing curve. Defaults to a decelerating ease-out, `cubic-bezier(0.22, 1, 0.36, 1)`.",
    },
    {
      name: "--met-tabs-height-duration",
      description:
        'How long the tab set takes to glide between panels of different height (default `320ms`). Not used with `transition="none"` or reduced motion.',
    },
    {
      name: "--met-tabs-height-easing",
      description:
        "Easing of that height glide (default `cubic-bezier(0.22, 1, 0.36, 1)`).",
    },
    {
      name: "--met-tabs-tab-font-size",
      description:
        'Tab label font size - overrides whatever `size` resolves to (`"md"` inherits the surrounding text size).',
    },
    {
      name: "--met-tabs-tab-letter-spacing",
      description: "Tab label letter spacing (default `0.005em`).",
    },
    {
      name: "--met-tabs-tab-text-transform",
      description:
        "Tab label `text-transform` (default `none`) - e.g. `uppercase` for a small-caps navigation style; combine with a wider letter spacing.",
    },
    {
      name: "--met-tabs-tablist-bg",
      description:
        'Background of the whole tab strip (default `transparent`). The `"segmented"`/`"glass"` variants use `--met-tabs-track-bg` for their track instead.',
    },
    {
      name: "--met-tabs-track-bg",
      description:
        'The rounded track behind the tabs in the `"segmented"` and `"glass"` variants.',
    },
    {
      name: "--met-tabs-track-padding",
      description:
        'Inset between the track edge and the tabs in the `"segmented"`/`"glass"` variants (default `4px`).',
    },
    {
      name: "--met-tabs-tab-active-shadow",
      description:
        'Shadow under the raised active chip in the `"segmented"`/`"glass"` variants.',
    },
    {
      name: "--met-tabs-solid-bg",
      description:
        'Active tab fill in the `"solid"` variant (default: the accent color darkened for AA text contrast).',
    },
    {
      name: "--met-tabs-solid-color",
      description:
        'Active tab label color in the `"solid"` variant (default white).',
    },
    {
      name: "--met-tabs-enclosed-bg",
      description:
        'In the `"enclosed"` variant, the open tab\'s background - set it to whatever the panels sit on (default: the elevated surface color) so the tab reads as one piece with its panel.',
    },
    {
      name: "--met-tabs-badge-bg",
      description:
        "Background of a tab's `badge` chip (default: a light tint of the label color).",
    },
    {
      name: "--met-tabs-badge-color",
      description: "Text color of a tab's `badge` chip.",
    },
    {
      name: "--met-tabs-sticky-top",
      description:
        "Distance from the viewport top where the docked bar sits (default `0px`) - set it to your fixed site header's height (spp2115's navbar.css does this from `--meteo-navbar-offset`).",
    },
    {
      name: "--met-tabs-dock-bg",
      description:
        "Background of the docked bar (default: the elevated surface color, like a site header). The older `--met-tabs-sticky-bg` is still honored when this is unset.",
    },
    {
      name: "--met-tabs-dock-shadow",
      description:
        "Shadow under the docked bar (default: a hairline plus a soft drop shadow). `none` removes it.",
    },
    {
      name: "--met-tabs-sticky-duration",
      description:
        "How long the docked bar takes to slide in or out, and to glide to a new `--met-tabs-sticky-top` (default `--met-duration-fast`) - match it to your header's slide so the two move as one.",
    },
    {
      name: "--met-tabs-sticky-easing",
      description: "Easing of that glide (default `--met-easing-standard`).",
    },
    {
      name: "--met-tabs-strip-height",
      description:
        "Read-only: published on the host while the docked bar is offered - its height, so page CSS can offset other sticky elements or `scroll-margin` below it. Never set it yourself.",
    },
  ],
});
