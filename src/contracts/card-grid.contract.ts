import type { CardGridProps } from "../components/card-grid/CardGrid";
import { defineComponentContract } from "./componentContract";

/**
 * `<met-card-grid>` - owns collection concerns only: responsive grid
 * layout, preferred column count, gaps, cross-card section alignment
 * (always on - see the approved plan's "alignSections removed from v1"
 * decision, no public prop for it), optional sorting, and collection-
 * level stagger coordination. Knows nothing about research stays,
 * projects, dates, or objectives.
 *
 * `content: "components"` / `allowedChildren: ["card"]` - the same
 * curated-container shape as `figure-grid.contract.ts`.
 *
 * Registered via a bespoke light custom element (`CardGrid.element.ts`,
 * modeled on `Project.element.ts`), not `defineMetElement` - its direct
 * `<met-card>` children must remain genuine light-DOM CSS grid items for
 * subgrid to work, and it needs `connectedCallback`/`MutationObserver`
 * logic (sorting, `cardDefaults` injection) neither `defineMetElement`
 * (forces a shadow root) nor `defineMetLightElement` (no lifecycle hook
 * beyond attribute sync) provides. See `CardGrid.element.ts`'s own
 * comment for how it still honors runtime-config overrides despite being
 * bespoke.
 */
export const cardGridContract = defineComponentContract<CardGridProps>()({
  name: "card-grid",
  tag: "met-card-grid",
  dokuwiki: {
    content: "components",
    paragraph: "block",
    allowedChildren: ["card"],
  },
  props: {
    columns: {
      attribute: "columns",
      kind: "number",
      min: 1,
      configurableDefault: true,
      inheritable: false,
      security: "none",
      description:
        "Preferred maximum column count - a ceiling, not a guarantee cards become unusably narrow (see minCardWidth).",
    },
    layout: {
      attribute: "layout",
      kind: "enum",
      values: ["auto", "list", "editorial"],
      configurableDefault: true,
      inheritable: false,
      security: "none",
      description:
        'Column arrangement. `auto` (default): as many columns as fit, cards of equal width. `list`: one full-width column (pair with `layout="auto"` or `horizontal` cards). `editorial`: like `auto`, but the first card spans two columns once the grid is wide enough (a card\'s own `span` overrides). DOM order is never changed.',
    },
    maxCardWidth: {
      attribute: "max-card-width",
      kind: "number",
      min: 1,
      configurableDefault: true,
      inheritable: false,
      security: "none",
      description:
        "Upper bound for a column's width, in px. With it set, columns stop growing and the set of columns is centred, instead of stretching a few cards across a very wide grid.",
    },
    schema: {
      attribute: "schema",
      kind: "enum",
      values: ["auto", "none"],
      configurableDefault: false,
      inheritable: false,
      security: "none",
      description:
        "Structured data. `auto` (default): the grid's cards are listed as one schema.org `ItemList` (name, summary, link and image exactly as authored on each card; nothing is inferred). `none`: leave the whole grid out of the page's JSON-LD. Applied by the DokuWiki plugin when it builds the page's structured data; it has no visual effect.",
    },
    minCardWidth: {
      attribute: "min-card-width",
      kind: "number",
      default: 240,
      min: 1,
      configurableDefault: true,
      inheritable: false,
      security: "none",
      description:
        "The floor a card's width never shrinks below (px) before wrapping to fewer columns instead.",
    },
    gap: {
      attribute: "gap",
      kind: "number",
      min: 0,
      configurableDefault: true,
      inheritable: false,
      security: "none",
      description:
        "Shorthand for both columnGap and rowGap when either isn't set individually. Visual spacing between rows/columns of cards - never the underlying CSS Grid row-gap on the shared subgrid track system (see CardGrid.css's own comment on why the structural grid always keeps row-gap: 0).",
    },
    columnGap: {
      attribute: "column-gap",
      kind: "number",
      min: 0,
      configurableDefault: true,
      inheritable: false,
      security: "none",
      description: "Horizontal spacing between columns of cards, in px.",
    },
    rowGap: {
      attribute: "row-gap",
      kind: "number",
      min: 0,
      configurableDefault: true,
      inheritable: false,
      security: "none",
      description:
        "Visual spacing between visual rows of cards, in px - implemented as spacing below each card, never as the structural grid's own CSS row-gap (which would leak between a card's internal media/header/section tracks).",
    },
    sort: {
      attribute: "sort",
      kind: "enum",
      values: ["none", "asc", "desc"],
      default: "none",
      configurableDefault: false,
      inheritable: false,
      security: "none",
      description:
        'Disabled by default ("none" retains authored order). Physically reorders direct <met-card> light-DOM children so rendered/keyboard/accessibility order always agree - never CSS `order`.',
    },
    sortBy: {
      attribute: "sort-by",
      kind: "string",
      configurableDefault: false,
      inheritable: false,
      security: "plain-text",
      description:
        "Generic key name - reads `data-<sortBy>` on each direct <met-card> child. Not a special Card prop; purely arbitrary author metadata the grid was told to sort by.",
    },
    sortType: {
      attribute: "sort-type",
      kind: "enum",
      values: ["text", "number", "date"],
      default: "text",
      configurableDefault: false,
      inheritable: false,
      security: "none",
      description:
        '"date" requires a strict, timezone-free ISO calendar key (YYYY-MM-DD) - compared as plain strings, never via JS Date parsing.',
    },
    cardDefaults: {
      attribute: "card-defaults",
      kind: "json",
      configurableDefault: false,
      inheritable: false,
      security: "structured",
      description:
        "Collection-level defaults applied to nested <met-card> children for any Card prop they don't already set explicitly - only Card props marked inheritable participate (enforced by cardDefaults.schema.ts). Precedence: Card built-in < runtime Card default < this < the child's own explicit value.",
    },
    mediaTrack: {
      attribute: "media-track",
      kind: "enum",
      // No "none" mode: forcing the shared media track off grid-wide
      // while a card still has a real `image` would either silently
      // hide that card's own media (masking real authored content - a
      // real bug caught in review) or desync it from a row-mate's
      // uniform span (breaking subgrid alignment) - there is no clean
      // semantics for "never reserve" that doesn't do one or the other,
      // so this mode was removed rather than shipped with either flaw.
      values: ["auto", "always"],
      default: "auto",
      configurableDefault: true,
      inheritable: false,
      security: "none",
      description:
        '"auto" (default): every direct card reserves the media track iff any direct card currently has media. "always" forces the media track on regardless of actual card content.',
    },
    fillWidth: {
      attribute: "fill-width",
      kind: "boolean",
      default: true,
      configurableDefault: true,
      inheritable: false,
      security: "none",
      description:
        "true (default): unused column slots collapse and the remaining cards expand to fill the available width. false: unused slots are preserved instead, so a partially filled row keeps the width implied by the configured column capacity rather than stretching its cards wider.",
    },
  },
  cssProperties: [
    {
      name: "--met-card-grid-min-width",
      description: "Column width floor - mirrors `minCardWidth`.",
      default: "240px",
    },
    {
      name: "--met-card-grid-columns",
      description: "Preferred maximum column count - mirrors `columns`.",
    },
    {
      name: "--met-card-grid-column-gap",
      description: "Horizontal spacing between columns of cards.",
    },
    {
      name: "--met-card-grid-row-gap",
      description:
        "Visual spacing between visual rows of cards - applied as spacing below each card, not the structural grid's own row-gap.",
    },
  ],
});
