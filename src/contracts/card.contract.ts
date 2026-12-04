import type { CardProps } from "../components/card/Card";
import { defineComponentContract } from "./componentContract";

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
    imageOptimize: {
      attribute: "image-optimize",
      kind: "enum",
      values: ["auto", "off"],
      default: "auto",
      configurableDefault: false,
      inheritable: false,
      security: "none",
      description:
        "Server-side responsive image optimization (DokuWiki plugin): `auto` serves AVIF/WebP at several widths with the original as fallback; `off` serves the image exactly as authored.",
    },
    imageFidelity: {
      attribute: "image-fidelity",
      kind: "enum",
      values: ["auto", "high", "lossless"],
      default: "auto",
      configurableDefault: false,
      inheritable: false,
      security: "none",
      description:
        "How faithfully the optimized copies preserve the image: `auto` picks by content (photo vs graphic), `high` favours quality, `lossless` never loses information. Only applies where the server optimizes images.",
    },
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
      name: "sections",
      description: "The container for all projected card-section tracks.",
    },
    {
      name: "section",
      description: "One projected card-section's own subgrid track wrapper.",
    },
  ],
});
