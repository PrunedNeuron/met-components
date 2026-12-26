import type { CardProps } from "../components/card/Card";
import { BADGE_VARIANTS } from "../shared/badge";
import { defineComponentContract } from "./componentContract";
import { IMAGE_DELIVERY_PROP_CONTRACT } from "./propGroups";

/**
 * `<met-card>` - one card in a `<met-card-grid>` (or standalone). Owns
 * card presentation only: optional media, title/subtitle/link, a visual
 * preset, surface/image styling, hover interaction, entrance animation,
 * and projection of arbitrary `<met-card-section>` children. Knows
 * nothing about research stays, projects, dates, or objectives - see
 * `card-section.contract.ts` for the generic per-section content model
 * that makes both real-world case studies expressible without a
 * domain-specific component.
 *
 * `content: "components"` / `allowedChildren: ["card-section"]` -
 * Card's own direct children are curated to sections only (its media/
 * header content comes from props, not markup), unlike
 * `card-section.contract.ts`'s own `"flow"` model for what a section may
 * contain.
 *
 * Deliberately does NOT spread `propGroups.ts`'s `FRAME_PROP_CONTRACT` -
 * that group is Figure/FigureGrid's own styling surface (captions,
 * lightbox/zoom, legacy modifiers, and a `background` that means "media
 * placeholder background") and would collide with Card's own `background`
 * (card surface) and pull in concepts Card has no use for. Card gets its
 * own entries below, reusing established meanings and types (the same
 * shadow-preset enum, the same hover-effect composable-token convention)
 * without inheriting Figure's specific prop set.
 *
 * Every `inheritable: true` prop here is exactly the set
 * `cardDefaults.schema.ts` (see `card-grid.contract.ts`'s own
 * `cardDefaults` prop) permits through `<met-card-grid>`'s collection
 * default mechanism - content/identity props (`image`, `href`, `title`,
 * `subtitle`, `alt`, `decorative`, `headingLevel`) are `inheritable:
 * false` both for semantic reasons and as a security boundary (a
 * `cardDefaults` payload can never inject an arbitrary `href` onto every
 * child card).
 */
export const cardContract = defineComponentContract<CardProps>()({
  name: "card",
  tag: "met-card",
  dokuwiki: {
    content: "components",
    paragraph: "block",
    allowedChildren: ["card-section"],
  },
  props: {
    image: {
      attribute: "image",
      kind: "string",
      configurableDefault: false,
      inheritable: false,
      security: "image-url",
      description: "Optional media image URL.",
    },
    alt: {
      attribute: "alt",
      kind: "string",
      configurableDefault: false,
      inheritable: false,
      security: "plain-text",
      description:
        "Accessible alt text for `image`. An explicit empty string keeps the image decorative - see `decorative` for the more explicit form.",
    },
    decorative: {
      attribute: "decorative",
      kind: "boolean",
      default: false,
      configurableDefault: false,
      inheritable: false,
      security: "none",
      description:
        "Marks `image` as purely decorative (empty alt), independent of whatever `alt` is set to.",
    },
    title: {
      attribute: "title",
      kind: "string",
      configurableDefault: false,
      inheritable: false,
      security: "plain-text",
      description:
        "The card's heading text - plain text, not rich/HTML content.",
    },
    subtitle: {
      attribute: "subtitle",
      kind: "string",
      configurableDefault: false,
      inheritable: false,
      security: "plain-text",
      description:
        "Optional secondary text below the title - plain text, not rich/HTML content.",
    },
    href: {
      attribute: "href",
      kind: "string",
      configurableDefault: false,
      inheritable: false,
      security: "navigation-url",
      description:
        "Optional link. When set, the media+header region (not the whole card body) becomes a single link, leaving card sections free to hold their own interactive content.",
    },
    headingLevel: {
      attribute: "heading-level",
      kind: "enum",
      values: ["1", "2", "3", "4", "5", "6"],
      default: "3",
      configurableDefault: false,
      inheritable: false,
      security: "none",
      description:
        "Semantic heading level for the title, for correct use in different page contexts.",
    },
    variant: {
      attribute: "variant",
      kind: "enum",
      values: ["inset", "flush", "plain"],
      default: "plain",
      configurableDefault: true,
      inheritable: true,
      security: "none",
      description:
        "Visual preset - a set of overridable defaults, not a locked style. Any explicit appearance prop below always overrides the preset's own default for that property.",
    },
    appearance: {
      attribute: "appearance",
      kind: "enum",
      values: ["filled", "outlined", "elevated", "flat", "minimal"],
      configurableDefault: true,
      inheritable: true,
      security: "none",
      description:
        "Surface treatment, orthogonal to `variant`. `filled` (default) is the variant's own surface, unchanged. `outlined`: a visible border, no shadow. `elevated`: a stronger shadow. `flat`: no shadow or border. `minimal`: no background, shadow or border. Explicit `background`/`shadow`/`border-*` props still win over the appearance.",
    },
    density: {
      attribute: "density",
      kind: "enum",
      values: ["compact", "normal", "comfortable"],
      configurableDefault: true,
      inheritable: true,
      security: "none",
      description:
        "Spacing scale for the card's own padding and gaps. `normal` (default) is unchanged; `compact` is about 25% tighter, `comfortable` about 25% looser. Explicit `padding`/`content-padding` always win.",
    },
    textAlign: {
      attribute: "text-align",
      kind: "enum",
      values: ["start", "center", "end"],
      configurableDefault: true,
      inheritable: true,
      security: "none",
      description:
        "Text alignment of the header and sections. Unset (default) inherits the page's own alignment.",
    },
    clickable: {
      attribute: "clickable",
      kind: "boolean",
      configurableDefault: true,
      inheritable: true,
      security: "none",
      description:
        "With `href`: the whole card becomes the link target (a stretched link - the title link's hit area covers the card). Still a single real `<a>`, so there is no nested or duplicate link; links inside sections stay independently clickable.",
    },
    layout: {
      attribute: "layout",
      kind: "enum",
      values: ["vertical", "horizontal", "auto"],
      configurableDefault: true,
      inheritable: true,
      security: "none",
      description:
        "Card orientation. `vertical` (default): media above the text, with header and section rows aligned across a `<met-card-grid>` row (subgrid). `horizontal`: media beside the text. `auto`: vertical when the card is narrower than 32rem, horizontal when wider (a container query on the card itself, so it follows the card's own width). Anything but plain `vertical` makes the card lay out its own content instead of sharing row tracks with its neighbours; it still spans the same rows and stretches to the row height.",
    },
    mediaPosition: {
      attribute: "media-position",
      kind: "enum",
      values: ["top", "bottom", "start", "end", "overlay", "background"],
      configurableDefault: true,
      inheritable: true,
      security: "none",
      description:
        'Where the image sits. `top` (default). `bottom`. `start`/`end`: beside the text (horizontal; collapses to the top when `layout="auto"` and the card is narrow). `overlay`: the image fills the card and the text sits over a darkening scrim. `background`: as `overlay` without the scrim - use only with images that keep the text readable.',
    },
    mediaWidth: {
      attribute: "media-width",
      kind: "string",
      configurableDefault: true,
      inheritable: true,
      security: "plain-text",
      description:
        "Width of the media column when it sits beside the text (a CSS length or percentage, e.g. `40%` or `12rem`). Default `38%`.",
    },
    span: {
      attribute: "span",
      kind: "number",
      min: 1,
      max: 4,
      configurableDefault: false,
      inheritable: false,
      security: "none",
      description:
        'Number of grid columns this card occupies inside a `<met-card-grid>` (1-4). Clamped to the columns the grid has at its current width, so a narrow grid never grows an implicit column; ignored in `layout="list"`. Never reorders the card.',
    },
    schema: {
      attribute: "schema",
      kind: "enum",
      values: ["auto", "none"],
      configurableDefault: false,
      inheritable: false,
      security: "none",
      description:
        "Structured data. `auto` (default): the card is listed in its grid's `ItemList`. `none`: leave this card out of the page's JSON-LD. Applied by the DokuWiki plugin when it builds the page's structured data; it has no visual effect.",
    },
    preset: {
      attribute: "preset",
      kind: "enum",
      values: [
        "editorial",
        "profile",
        "publication",
        "project",
        "media",
        "feature",
        "stat",
      ],
      configurableDefault: true,
      inheritable: true,
      security: "none",
      description:
        "A named bundle of the axis props below (appearance, density, layout, media-position, media-width, text-align, clickable). Any prop written explicitly always wins over the preset's value. `editorial`: minimal, comfortable. `profile`: centred, outlined, round portrait. `publication`: compact, outlined, small media beside the text. `project`: elevated, whole card clickable. `media`: image behind the text. `feature`: elevated, comfortable, horizontal when wide. `stat`: centred, outlined, comfortable.",
    },
    badge: {
      attribute: "badge",
      kind: "string",
      configurableDefault: false,
      inheritable: false,
      security: "plain-text",
      description:
        "Short label pinned to the card's top-start corner (over the media when there is one) - a category, status or year. Plain text; it takes no layout space and never shifts the row tracks.",
    },
    badgeVariant: {
      attribute: "badge-variant",
      kind: "enum",
      values: BADGE_VARIANTS,
      default: "solid",
      configurableDefault: true,
      inheritable: true,
      security: "none",
      description:
        "The badge's look. `frosted`: translucent and light, the image blurred behind it. `dark`: the same in dark, with white text. `solid`: an opaque surface. `accent`: the accent color with white text.",
    },
    background: {
      attribute: "background",
      kind: "string",
      configurableDefault: true,
      inheritable: true,
      security: "plain-text",
      description: "Any CSS color - the card's own surface background.",
    },
    mediaBackground: {
      attribute: "media-background",
      kind: "string",
      configurableDefault: true,
      inheritable: true,
      security: "plain-text",
      description:
        "Any CSS color - the media/image-area placeholder background, independent of the card's own surface `background`.",
    },
    textColor: {
      attribute: "text-color",
      kind: "string",
      configurableDefault: true,
      inheritable: true,
      security: "plain-text",
      description: "Any CSS color - primary text color.",
    },
    mutedColor: {
      attribute: "muted-color",
      kind: "string",
      configurableDefault: true,
      inheritable: true,
      security: "plain-text",
      description:
        "Any CSS color - secondary/muted text color (e.g. the subtitle).",
    },
    accentColor: {
      attribute: "accent-color",
      kind: "string",
      configurableDefault: true,
      inheritable: true,
      security: "plain-text",
      description: "Any CSS color - links/focus/accent color.",
    },
    radius: {
      attribute: "radius",
      kind: "number",
      min: 0,
      configurableDefault: true,
      inheritable: true,
      security: "none",
      description: "Corner rounding, in px.",
    },
    shadow: {
      attribute: "shadow",
      kind: "enum",
      values: ["none", "soft", "medium", "strong"],
      aliases: { subtle: "soft" },
      configurableDefault: true,
      inheritable: true,
      security: "none",
      description:
        "Drop-shadow strength. Each variant preset supplies its own CSS-level default (Card.css's override-var pattern) - an explicit value here always overrides it.",
    },
    borderWidth: {
      attribute: "border-width",
      kind: "number",
      min: 0,
      configurableDefault: true,
      inheritable: true,
      security: "none",
      description: "Border width, in px.",
    },
    borderColor: {
      attribute: "border-color",
      kind: "string",
      configurableDefault: true,
      inheritable: true,
      security: "plain-text",
      description: "Any CSS color.",
    },
    borderOpacity: {
      attribute: "border-opacity",
      kind: "number",
      min: 0,
      max: 1,
      configurableDefault: true,
      inheritable: true,
      security: "none",
      description: "Multiplies `borderColor`'s alpha (0-1).",
    },
    padding: {
      attribute: "padding",
      kind: "number",
      min: 0,
      configurableDefault: true,
      inheritable: true,
      security: "none",
      description: "Outer card padding, in px.",
    },
    contentPadding: {
      attribute: "content-padding",
      kind: "number",
      min: 0,
      configurableDefault: true,
      inheritable: true,
      security: "none",
      description:
        "Padding around the header/sections content area specifically, independent of `padding`.",
    },
    titleSize: {
      attribute: "title-size",
      kind: "string",
      configurableDefault: true,
      inheritable: true,
      security: "none",
      description:
        'CSS font-size value for the Card title, e.g. "1.25rem", "20px", or "clamp(1.1rem, 1.5vw, 1.3rem)".',
    },
    imageHeight: {
      attribute: "image-height",
      kind: "number",
      min: 0,
      configurableDefault: true,
      inheritable: true,
      security: "none",
      description:
        "Fixed media box height, in px - prevents layout shift while the image loads.",
    },
    imageRatio: {
      attribute: "image-ratio",
      kind: "string",
      configurableDefault: true,
      inheritable: true,
      security: "none",
      description:
        'CSS aspect-ratio for the media box, e.g. "16/9". Independent of `imageHeight`.',
    },
    imageFit: {
      attribute: "image-fit",
      kind: "enum",
      values: ["cover", "contain", "fill", "none"],
      configurableDefault: true,
      inheritable: true,
      contextDependent: true,
      security: "none",
      description:
        "CSS object-fit for the image. Built-in default depends on `variant` (flush defaults to fill, inset to cover) - see Card.tsx's own resolution.",
    },
    imagePosition: {
      attribute: "image-position",
      kind: "string",
      configurableDefault: true,
      inheritable: true,
      security: "none",
      description: "CSS object-position for the image.",
    },
    imageRadius: {
      attribute: "image-radius",
      kind: "number",
      min: 0,
      configurableDefault: true,
      inheritable: true,
      security: "none",
      description:
        "Corner rounding for the image itself, in px, independent of the card's own `radius`.",
    },
    loading: {
      attribute: "loading",
      kind: "enum",
      values: ["lazy", "eager"],
      default: "lazy",
      configurableDefault: true,
      inheritable: true,
      security: "none",
      description: "Native image `loading` attribute.",
    },
    ...IMAGE_DELIVERY_PROP_CONTRACT,
    fetchPriority: {
      attribute: "fetch-priority",
      kind: "enum",
      values: ["high", "low", "auto"],
      configurableDefault: true,
      inheritable: true,
      security: "none",
      description: "Native image `fetchpriority` attribute.",
    },
    loadAnimation: {
      attribute: "load-animation",
      kind: "enum",
      values: ["none", "fade", "fade-up", "fade-scale", "zoom-in"],
      configurableDefault: true,
      inheritable: true,
      contextDependent: true,
      security: "none",
      description:
        "Entrance animation played once on scroll into view. Built-in default depends on `variant` - see Card.tsx's own resolution.",
    },
    hoverEffect: {
      attribute: "hover-effect",
      kind: "string",
      configurableDefault: true,
      inheritable: true,
      contextDependent: true,
      security: "plain-text",
      description:
        "Space-separated hover effects to combine: lift, zoom, glow. Built-in default depends on `variant` - see Card.tsx's own resolution.",
    },
    hoverIntensity: {
      attribute: "hover-intensity",
      kind: "number",
      default: 1,
      min: 0,
      configurableDefault: true,
      inheritable: true,
      security: "none",
      description:
        "Multiplier for hover-effect strength - 0.5 = half as pronounced, 2 = double.",
    },
    hoverDuration: {
      attribute: "hover-duration",
      kind: "number",
      min: 0,
      configurableDefault: true,
      inheritable: true,
      security: "none",
      description: "Transition speed for `hoverEffect`, in seconds.",
    },
  },
  slots: [
    {
      name: "",
      description:
        "Default slot: `<met-card-section>` children, each projected into its own subgrid track so sections line up across the cards of a `<met-card-grid>`.",
    },
  ],
  // Tier-2 tokens, declared on `:host` in `shared/card-base.css`. An author
  // rule targeting `met-card` (or an ancestor) overrides the default; a
  // prop written to the same appearance (e.g. `radius`) is applied as
  // inline style on the host and therefore wins over both.
  cssProperties: [
    {
      name: "--met-card-bg",
      description: "Card surface background.",
      default: "var(--met-color-surface)",
    },
    {
      name: "--met-card-media-bg",
      description: "Media/image-area placeholder background.",
      default: "var(--met-color-surface-muted, #eee)",
    },
    {
      name: "--met-card-text",
      description: "Primary text color.",
      default: "var(--met-color-text)",
    },
    {
      name: "--met-card-muted",
      description: "Secondary text color (subtitle, metadata labels).",
      default: "var(--met-color-text-muted)",
    },
    {
      name: "--met-card-accent",
      description: "Focus ring and glow color.",
      default: "var(--met-color-accent)",
    },
    {
      name: "--met-card-radius",
      description: "Corner radius.",
      default: "var(--met-radius-md)",
    },
    {
      name: "--met-card-shadow",
      description: "Resting box-shadow.",
      default: "none",
    },
    {
      name: "--met-card-border-width",
      description: "Border width.",
      default: "0px",
    },
    {
      name: "--met-card-border-color",
      description: "Border color (before `--met-card-border-opacity`).",
      default: "rgba(0, 0, 0, 1)",
    },
    {
      name: "--met-card-border-opacity",
      description: "Border color opacity, 0-1.",
      default: "0.08",
    },
    {
      name: "--met-card-padding",
      description: "Outer card padding.",
      default: "0px",
    },
    {
      name: "--met-card-content-padding",
      description: "Inline padding of the header and sections.",
      default: "1rem",
    },
    {
      name: "--met-card-title-size",
      description: "Title font size.",
      default: "1.0625rem",
    },
    {
      name: "--met-card-title-weight",
      description: "Title font weight.",
      default: "600",
    },
    {
      name: "--met-card-header-gap",
      description: "Gap between title and subtitle.",
      default: "0.25rem",
    },
    {
      name: "--met-card-image-height",
      description: "Fixed media box height.",
      default: "200px",
    },
    {
      name: "--met-card-image-radius",
      description: "Corner radius of the image itself.",
      default: "0px",
    },
    {
      name: "--met-card-section-spacing",
      description:
        "Space between consecutive sections (`density` scales it: 0.5rem compact, 1rem comfortable).",
      default: "0.7rem",
    },
    {
      name: "--met-card-media-width",
      description:
        "Width of the media beside the text (`media-position` start/end, `layout` horizontal or auto).",
      default: "38%",
    },
    {
      name: "--met-card-overlay-media-bg",
      description:
        "Media background behind overlay/background text while the image loads or if it fails.",
      default: "#1f2328",
    },
    {
      name: "--met-card-badge-bg",
      description: "Badge background.",
    },
    {
      name: "--met-card-badge-text",
      description: "Badge text color.",
    },
    {
      name: "--met-card-hover-lift",
      description: "Distance the `lift` hover effect raises the card.",
      default: "4px",
    },
    {
      name: "--met-card-hover-intensity",
      description: "Multiplier for every hover effect.",
      default: "1",
    },
    {
      name: "--met-card-hover-duration",
      description: "Hover transition duration.",
      default: "var(--met-duration-fast)",
    },
  ],
  cssParts: [
    { name: "media", description: "The media/image container." },
    { name: "image", description: "The `<img>` element itself." },
    { name: "header", description: "The title/subtitle container." },
    {
      name: "header-link",
      description:
        "The nested-subgrid link wrapper around media+header, present only when `href` is set.",
    },
    { name: "title", description: "The heading element." },
    {
      name: "subtitle",
      description: "The subtitle element, present only when `subtitle` is set.",
    },
    {
      name: "badge",
      description: "The corner label, present only when `badge` is set.",
    },
    {
      name: "sections",
      description: "The container for all projected card-section tracks.",
    },
    {
      name: "section",
      description: "One projected card-section's own subgrid track wrapper.",
    },
  ],
});
