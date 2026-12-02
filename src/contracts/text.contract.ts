import type { TextProps } from "../components/text/Text";
import { defineComponentContract } from "./componentContract";

/**
 * The canonical machine-readable contract for `<met-text>` - a small,
 * general-purpose wrapper for applying pure-CSS text manipulations
 * (`text-align`, `text-wrap`, `text-transform`, ...) to whatever flow
 * content it surrounds, without needing a dedicated component for each
 * one. Every prop is a no-op when absent - an unadorned `<met text>`
 * produces zero visual difference from its own content rendered bare.
 * The one implied value: justified text (`justify`, or
 * `align="justify"`) gets `text-wrap: pretty` unless `wrap` is authored,
 * since justification is exactly where avoiding short last lines and
 * loose rivers matters most.
 *
 * `variant` bundles common typographic patterns (an eyebrow label, a lead
 * paragraph, ...); the individual props (`size`, `weight`, `tone`, ...)
 * always override whatever a variant sets - text.css lists the variant
 * rules first, at the same specificity. Everything here is visual only:
 * no prop changes the document structure (an eyebrow or display text is
 * not a heading), so headings and reading order stay exactly as
 * authored for search engines and assistive technology.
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
    id: {
      attribute: "id",
      kind: "string",
      configurableDefault: false,
      inheritable: false,
      security: "plain-text",
      description:
        "Stable native HTML id, a link target (`#id`). A heading (`heading-level`) gets its own section id automatically.",
    },
    justify: {
      attribute: "justify",
      kind: "boolean",
      default: false,
      configurableDefault: false,
      inheritable: false,
      security: "none",
      description:
        'Shorthand for `align="justify"`. If both are set, `align` wins. Justified text is also hyphenated (`hyphens: auto` for words of 7+ letters, unless `hyphens` says otherwise) and gets `text-wrap: pretty` (no orphaned last words) unless `wrap` says otherwise - together they keep justified lines evenly spaced, as in a typeset journal.',
    },
    justifyScope: {
      attribute: "justify-scope",
      kind: "enum",
      values: ["prose", "all"],
      default: "prose",
      configurableDefault: false,
      inheritable: false,
      security: "none",
      description:
        'What justification reaches. `"prose"` (default) justifies running text only - lists, headings, tables, code, quotes and nested figures, figure grids, tables, math and bibliographies stay start-aligned (a justified bullet or reference list reads poorly, and an unaligned figure caption stays distinct from the body text; a figure\'s own `caption-align="justify"` still wins). `"all"` lets everything inside inherit the justification, as before this option existed.',
    },
    justifyMin: {
      attribute: "justify-min",
      kind: "enum",
      values: ["none", "sm", "md", "lg"],
      default: "sm",
      configurableDefault: false,
      inheritable: false,
      security: "none",
      description:
        'The narrowest column that stays justified - below it, the text falls back to start alignment (still hyphenated), avoiding the gaps justification opens in a very narrow measure. `"sm"` (default) 18rem - a 375px phone stays justified, a 320px one falls back - `"md"` 24rem, `"lg"` 32rem, measured against the surrounding container (a project, a tab panel) or, outside any container, the screen; `"none"` justifies at every width.',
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
      description:
        'Sets the CSS `text-wrap` value on the wrapped content. Defaults to `"pretty"` when the text is justified (`justify` or `align="justify"`); otherwise nothing is set, exactly as in plain CSS.',
    },
    case: {
      attribute: "case",
      kind: "enum",
      values: ["upper", "lower", "title", "none"],
      configurableDefault: false,
      inheritable: false,
      security: "none",
      description:
        'Sets the CSS `text-transform` value on the wrapped content (`upper` -> `uppercase`, `lower` -> `lowercase`, `title` -> `capitalize`, `none` -> `none`, e.g. to undo the uppercase of `variant="eyebrow"`). Visual only - screen readers and search engines read the authored text.',
    },
    variant: {
      attribute: "variant",
      kind: "enum",
      values: [
        "eyebrow",
        "lead",
        "display",
        "subtitle",
        "caption",
        "muted",
        "quote",
        "title",
        "kicker",
        "overline",
        "small",
        "highlight",
        "callout",
        "pullquote",
      ],
      configurableDefault: false,
      inheritable: false,
      security: "none",
      description:
        'A ready-made typographic pattern: `"eyebrow"` - a small, uppercase, letter-spaced accent label above a heading; `"lead"` - a larger, relaxed introductory paragraph; `"display"` - large, bold, tightly set statement text that scales with the viewport; `"subtitle"` - a slightly larger, medium-weight muted line under a title; `"caption"` - small muted supporting text; `"muted"` - de-emphasized text color only; `"quote"` - an italic quotation with an accent rule at its inline-start edge (rendered as a real `<blockquote>`); `"pullquote"` - a larger, centered display quotation set off by rules above and below (also a `<blockquote>`); `"title"` - a bold section title in the page heading scale; `"kicker"` - a short accent-colored label before a title (sentence case, unlike the uppercase eyebrow); `"overline"` - a tiny, widely tracked uppercase label in muted ink; `"small"` - fine print (a real `<small>`); `"highlight"` - a soft marker highlight behind the text (a real `<mark>`); `"callout"` - a tinted note panel with an accent rule (`tone="warning"` makes it a warning). Variants are visual: only `quote`/`pullquote` (blockquote), `small` and `highlight` (mark) change the element, because their meaning does - an eyebrow, title or display line is never silently turned into a heading (use `heading-level`). Every individual prop below overrides what the variant sets.',
    },
    size: {
      attribute: "size",
      kind: "enum",
      values: ["xs", "sm", "md", "lg", "xl", "2xl"],
      configurableDefault: false,
      inheritable: false,
      security: "none",
      description:
        "Font size relative to the surrounding text (`em`-based, so it also works on an inline phrase): `xs` 0.75, `sm` 0.875, `md` 1, `lg` 1.125, `xl` 1.25, `2xl` 1.5.",
    },
    weight: {
      attribute: "weight",
      kind: "enum",
      values: ["light", "normal", "medium", "semibold", "bold"],
      configurableDefault: false,
      inheritable: false,
      security: "none",
      description:
        "Font weight: `light` 300, `normal` 400, `medium` 500, `semibold` 600, `bold` 700 (the nearest weight the page's font provides is used).",
    },
    italic: {
      attribute: "italic",
      kind: "boolean",
      default: false,
      configurableDefault: false,
      inheritable: false,
      security: "none",
      description:
        "Sets `font-style: italic` (visual emphasis only - use DokuWiki's `//emphasis//` for semantic emphasis).",
    },
    font: {
      attribute: "font",
      kind: "enum",
      values: ["sans", "serif", "mono"],
      configurableDefault: false,
      inheritable: false,
      security: "none",
      description:
        "Font family class: the system sans-serif, serif, or monospace stack - generic families only, so no web font is ever downloaded.",
    },
    tone: {
      attribute: "tone",
      kind: "enum",
      values: ["muted", "accent", "strong", "primary", "warning"],
      configurableDefault: false,
      inheritable: false,
      security: "none",
      description:
        "Text color from the site palette: `muted` (secondary text), `accent` (the accent color, darkened slightly for legible body text), `strong` (full-strength text color), `primary` (the site's primary/link color) or `warning` (the site's warning color; on `variant=\"callout\"` it turns the panel into a warning). All meet WCAG AA contrast on the default light surfaces.",
    },
    leading: {
      attribute: "leading",
      kind: "enum",
      values: ["none", "tight", "snug", "normal", "relaxed", "loose"],
      configurableDefault: false,
      inheritable: false,
      security: "none",
      description:
        "Line height: `none` 1, `tight` 1.2, `snug` 1.375, `normal` 1.5, `relaxed` 1.65, `loose` 1.9.",
    },
    tracking: {
      attribute: "tracking",
      kind: "enum",
      values: ["tighter", "tight", "normal", "wide", "wider", "widest"],
      configurableDefault: false,
      inheritable: false,
      security: "none",
      description:
        "Letter spacing: `tighter` -0.04em, `tight` -0.02em, `normal` 0, `wide` 0.025em, `wider` 0.05em, `widest` 0.1em (wide tracking suits uppercase labels).",
    },
    decoration: {
      attribute: "decoration",
      kind: "enum",
      values: ["underline", "overline", "line-through", "none"],
      configurableDefault: false,
      inheritable: false,
      security: "none",
      description:
        "Sets `text-decoration-line`, with a slightly offset, thinner line for underline/overline. Avoid underlining non-link text where readers might expect a link.",
    },
    caps: {
      attribute: "caps",
      kind: "enum",
      values: ["small", "all-small"],
      configurableDefault: false,
      inheritable: false,
      security: "none",
      description:
        "Small capitals via `font-variant-caps`: `small` (lowercase letters as small caps) or `all-small` (every letter). Fonts without real small caps get synthesized ones.",
    },
    numeric: {
      attribute: "numeric",
      kind: "enum",
      values: ["tabular", "proportional", "lining", "oldstyle"],
      configurableDefault: false,
      inheritable: false,
      security: "none",
      description:
        "Digit style via `font-variant-numeric`: `tabular` (equal-width digits that line up in columns - good for figures and measurements), `proportional`, `lining`, or `oldstyle` (text figures that blend into prose). Depends on the font's own OpenType support.",
    },
    hyphens: {
      attribute: "hyphens",
      kind: "enum",
      values: ["auto", "manual", "none"],
      configurableDefault: false,
      inheritable: false,
      security: "none",
      description:
        "Sets `hyphens`. `auto` lets the browser hyphenate long words using the page language (a good companion to `justify` in narrow columns); `manual` only breaks at soft hyphens; `none` never hyphenates.",
    },
    lines: {
      attribute: "lines",
      kind: "enum",
      values: ["1", "2", "3", "4", "5", "6"],
      configurableDefault: false,
      inheritable: false,
      security: "none",
      description:
        "Clamps the text to this many lines, ending with an ellipsis (renders as a block). The hidden remainder is only visually truncated - it stays in the page for search engines and screen readers - so use it for previews/teasers, not for content readers must see.",
    },
    columns: {
      attribute: "columns",
      kind: "enum",
      values: ["2", "3"],
      configurableDefault: false,
      inheritable: false,
      security: "none",
      description:
        "Flows the content into this many newspaper-style columns (renders as a block). Each column is at least 18rem wide, so it automatically drops to fewer columns - down to one on phones - when space is short.",
    },
    as: {
      attribute: "as",
      kind: "enum",
      values: [
        "p",
        "span",
        "h1",
        "h2",
        "h3",
        "h4",
        "h5",
        "h6",
        "blockquote",
        "small",
        "strong",
        "em",
        "mark",
      ],
      configurableDefault: false,
      inheritable: false,
      security: "none",
      description:
        'The real HTML element the content is rendered as, server-side, so search engines and assistive technology read its meaning (a custom element is only a generic container to them): `"h1"`-`"h6"` make one heading of the text (with a section id and a table-of-contents entry, like a wiki heading), `"blockquote"` a quotation, `"strong"`/`"em"`/`"mark"`/`"small"`/`"span"` wrap each paragraph\'s text, `"p"` keeps the paragraphs. Without it, `heading-level` or the `variant` decide (quote: blockquote, small: small, highlight: mark), else the paragraphs stay as written.',
    },
    headingLevel: {
      attribute: "heading-level",
      kind: "enum",
      values: ["1", "2", "3", "4", "5", "6"],
      configurableDefault: false,
      inheritable: false,
      security: "none",
      description:
        'Renders the text as a real heading of this level (`as="h2"` etc. for short), styled by `variant`/`size`/... when set and by the site\'s own heading styles otherwise - so `<met text variant="display" heading-level="1">` is a display-styled page title that search engines read as the H1. Choose the level that fits the page outline.',
    },
    cite: {
      attribute: "cite",
      kind: "string",
      configurableDefault: false,
      inheritable: false,
      security: "rich-text",
      description:
        'For a quotation (`variant="quote"`/`"pullquote"` or `as="blockquote"`): who or what is quoted. Rendered below it as a `<figcaption><cite>`, the standard markup that ties a quotation to its source.',
    },
    measure: {
      attribute: "measure",
      kind: "enum",
      values: ["narrow", "reading", "wide"],
      configurableDefault: false,
      inheritable: false,
      security: "none",
      description:
        "Caps the line length for comfortable reading on wide screens: `narrow` about 50 characters, `reading` about 68 (the typographic optimum), `wide` about 85. The text box shrinks; its alignment within the page follows `align`.",
    },
    dropcap: {
      attribute: "dropcap",
      kind: "boolean",
      default: false,
      configurableDefault: false,
      inheritable: false,
      security: "none",
      description:
        "Enlarges the first letter of the first paragraph into a drop cap spanning about three lines (renders as a block). Decorative only; the letter is still read as part of its word.",
    },
  },
});
