import type { FigureProps } from "../components/figure/Figure";
import { BADGE_POSITIONS, BADGE_VARIANTS } from "../shared/badge";
import { defineComponentContract } from "./componentContract";
import {
  FRAME_PROP_CONTRACT,
  IMAGE_DELIVERY_PROP_CONTRACT,
} from "./propGroups";
import {
  imageAttributionProps,
  imageCreatorProp,
  schemaIdProps,
} from "./structuredData.shared";

/**
 * The canonical machine-readable contract for `<met-figure>`/`<wiki-figure>`.
 *
 * Ships design.md §19's redesigned default baseline - `fit: "responsive"`
 * was already Figure's real behavior even before this contract existed
 * (see `Figure.tsx`'s own `rawFit === undefined` branch), and
 * `captionAlign: "left"`/`loadAnimation: "fade-up"`/`lightbox`/
 * `zoomable: true` now are too, backed by explicit-intent resolution in
 * `Figure.tsx` (an explicit `href` wins over a merely defaulted
 * lightbox; an explicit `lightbox`/`zoomable`/`clickAction`/`zoomPan`
 * value - `true` OR `false` - always wins over both the default and
 * `href`; see that function's own `explicitLightbox`/`isLightbox`
 * comments) and covered by `Figure.test.tsx`'s "new baseline defaults"
 * and "explicit intent" test groups (design.md §20/§22).
 *
 * These four props' `default` here deliberately DIFFERS from
 * `FRAME_PROP_CONTRACT`'s own value for the same keys (see
 * `propGroups.ts`'s header comment) - `FigureGrid.tsx` hasn't adopted
 * this baseline yet, so `figureGridContract` still needs the old
 * defaults to stay truthful about what it actually renders. Overriding
 * just `default` (spread first, then reassigned) below, rather than
 * forking the whole shared entry, keeps every other facet - attribute
 * name, kind, security, description - identical between the two
 * components' contracts, exactly as before.
 */
export const figureContract = defineComponentContract<FigureProps>()({
  name: "figure",
  tag: "met-figure",
  aliases: ["wiki-figure"],
  dokuwiki: {
    content: "leaf",
    paragraph: "block",
  },
  props: {
    ...schemaIdProps("the figure's image"),
    ...imageAttributionProps,
    ...imageCreatorProp,
    id: {
      attribute: "id",
      kind: "string",
      configurableDefault: false,
      inheritable: false,
      security: "plain-text",
      description:
        "Stable native HTML id used for fragment navigation and scholarly cross-references.",
    },
    src: {
      attribute: "src",
      kind: "string",
      configurableDefault: false,
      inheritable: false,
      security: "image-url",
      description:
        "Image URL - any format the browser supports (PNG, JPEG, SVG, WebP, AVIF, data: URIs, ...).",
    },
    alt: {
      attribute: "alt",
      kind: "string",
      configurableDefault: false,
      inheritable: false,
      security: "plain-text",
      description:
        'Accessible alt text. Falls back to a plain-text derivation of `caption`, then `title`, if omitted. An explicit empty value (`alt=""`) is respected as-is, never re-collapsed into the caption/title fallback.',
    },
    decorative: {
      attribute: "decorative",
      kind: "boolean",
      configurableDefault: false,
      inheritable: false,
      security: "none",
      description:
        'Marks the image as purely decorative for assistive tech - forces alt="" regardless of alt/caption/title, and suppresses the missing-accessible-text dev warning.',
    },
    title: {
      attribute: "title",
      kind: "string",
      configurableDefault: false,
      inheritable: false,
      security: "rich-text",
      description: 'Short label, e.g. "Figure 1".',
    },
    caption: {
      attribute: "caption",
      kind: "string",
      configurableDefault: false,
      inheritable: false,
      security: "rich-text",
      description:
        'The description. May contain HTML - see the "Rich captions" docs page.',
    },
    width: {
      attribute: "width",
      kind: "number",
      min: 0,
      configurableDefault: false,
      inheritable: false,
      security: "none",
      description: "Max width in px.",
    },
    ratio: {
      attribute: "ratio",
      kind: "string",
      configurableDefault: false,
      inheritable: false,
      security: "none",
      description: 'CSS `aspect-ratio`, e.g. "16/9", "4/3".',
    },
    intrinsicWidth: {
      attribute: "intrinsic-width",
      kind: "number",
      min: 0,
      configurableDefault: false,
      inheritable: false,
      security: "none",
      description:
        "Native `<img width>` - the image's real pixel width, letting the browser reserve its on-page footprint before it loads. Distinct from `width` (max render width, a CSS custom property).",
    },
    intrinsicHeight: {
      attribute: "intrinsic-height",
      kind: "number",
      min: 0,
      configurableDefault: false,
      inheritable: false,
      security: "none",
      description: "Native `<img height>` - see `intrinsicWidth`.",
    },
    lightboxCaption: {
      attribute: "lightbox-caption",
      kind: "string",
      configurableDefault: false,
      inheritable: false,
      security: "rich-text",
      description:
        'Separate caption text shown only in the lightbox. Set to the literal string "false" to hide it, or use `hideLightboxCaption`.',
    },
    hideLightboxCaption: {
      attribute: "hide-lightbox-caption",
      kind: "boolean",
      default: true,
      configurableDefault: true,
      inheritable: true,
      security: "none",
      description: "Hides the lightbox caption entirely.",
    },
    showLightboxCaption: {
      attribute: "show-lightbox-caption",
      kind: "boolean",
      default: false,
      configurableDefault: true,
      inheritable: true,
      security: "none",
      description: "Opts back into showing the lightbox caption.",
    },
    href: {
      attribute: "href",
      kind: "string",
      configurableDefault: false,
      inheritable: false,
      security: "navigation-url",
      description:
        "Wraps the image in a link. Ignored if `lightbox` is also set.",
    },
    fullSrc: {
      attribute: "full-src",
      kind: "string",
      configurableDefault: false,
      inheritable: false,
      security: "image-url",
      description:
        "Separate, higher-resolution image shown only in the lightbox. Falls back to `src` when omitted.",
    },
    srcset: {
      attribute: "srcset",
      kind: "string",
      configurableDefault: false,
      inheritable: false,
      security: "srcset",
      description:
        "Standard HTML `srcset` for the on-page thumbnail. The lightbox always shows `fullSrc`/`src` at full resolution.",
    },
    sizes: {
      attribute: "sizes",
      kind: "string",
      configurableDefault: false,
      inheritable: false,
      security: "plain-text",
      description:
        "Standard HTML `sizes`. Only meaningful together with a width-descriptor `srcset`.",
    },
    ...IMAGE_DELIVERY_PROP_CONTRACT,
    fetchPriority: {
      attribute: "fetch-priority",
      kind: "enum",
      values: ["high", "low", "auto"],
      configurableDefault: false,
      inheritable: false,
      security: "none",
      description:
        "Hints the browser's fetch scheduling priority for this image.",
    },
    source: {
      attribute: "source",
      kind: "string",
      configurableDefault: false,
      inheritable: false,
      security: "rich-text",
      description:
        'Where the imagery originates from. Rendered as a small "Source: ..." line.',
    },
    credit: {
      attribute: "credit",
      kind: "string",
      configurableDefault: false,
      inheritable: false,
      security: "rich-text",
      description: 'Who to credit. Rendered as a small "Credit: ..." line.',
    },
    license: {
      attribute: "license",
      kind: "string",
      configurableDefault: false,
      inheritable: false,
      security: "rich-text",
      description:
        'The usage license. Rendered as a small "License: ..." line.',
    },
    fit: {
      attribute: "fit",
      kind: "enum",
      values: ["cover", "responsive", "original"],
      // The pre-rename spellings, still on published pages.
      aliases: { fit: "responsive", natural: "responsive" },
      default: "responsive",
      configurableDefault: true,
      inheritable: true,
      security: "none",
      description: "How the image is sized within the figure.",
    },
    position: {
      attribute: "position",
      kind: "enum",
      values: ["float-left", "float-right", "side", "full-bleed"],
      configurableDefault: false,
      inheritable: false,
      security: "none",
      description:
        "Standalone page-flow positioning. Not a FigureGrid-item default - see design.md's standalone-placement-vs-collection-layout split.",
    },
    captionOverlay: {
      attribute: "caption-overlay",
      kind: "enum",
      values: ["none", "always", "hover"],
      default: "none",
      configurableDefault: true,
      inheritable: true,
      security: "none",
      description:
        "Whether/how the caption floats over the image instead of sitting below it.",
    },
    badge: {
      attribute: "badge",
      kind: "string",
      configurableDefault: false,
      inheritable: false,
      security: "plain-text",
      description:
        'A short label on the image itself: a time ("10:51 UTC"), a panel letter, a run name. Plain text; it takes no layout space, is read out with the image and also shown in the lightbox.',
    },
    badgeVariant: {
      attribute: "badge-variant",
      kind: "enum",
      values: BADGE_VARIANTS,
      default: "frosted",
      configurableDefault: true,
      inheritable: true,
      security: "none",
      description:
        "The badge's look. `frosted`: translucent and light, the image blurred behind it. `dark`: the same in dark, with white text. `solid`: an opaque surface. `accent`: the accent color with white text.",
    },
    badgePosition: {
      attribute: "badge-position",
      kind: "enum",
      values: BADGE_POSITIONS,
      default: "top-right",
      configurableDefault: true,
      inheritable: true,
      security: "none",
      description: "The corner of the image the badge sits in.",
    },
    badgeInset: {
      attribute: "badge-inset",
      kind: "string",
      default: "0.5rem",
      configurableDefault: true,
      inheritable: true,
      security: "plain-text",
      description:
        'The badge\'s distance from its corner: one CSS length for both edges, or two ("vertical horizontal"). Percentages follow the image\'s size, so `"9% 16%"` keeps a badge inside a plot\'s axes and off its color scale at any width.',
    },
    ...FRAME_PROP_CONTRACT,
    // Figure's redesigned default baseline (design.md §19) - see this
    // file's own header comment for why these four override
    // FRAME_PROP_CONTRACT's shared value instead of changing it directly.
    // `captionAlign`/`lightbox` are also flagged `contextDependent`
    // (unlike FigureGrid's own copy of these same keys) - Figure.tsx's
    // own built-in fallback for each depends on another prop too (the
    // `center-text` modifier; `href`), which a flat runtime-config
    // substitution can't express - see componentContract.ts's own
    // comment on that field, and Figure.tsx's `resolvedAlign`/`isLightbox`.
    captionAlign: {
      ...FRAME_PROP_CONTRACT.captionAlign,
      default: "left",
      contextDependent: true,
    },
    loadAnimation: {
      ...FRAME_PROP_CONTRACT.loadAnimation,
      default: "fade-up",
    },
    lightbox: {
      ...FRAME_PROP_CONTRACT.lightbox,
      default: true,
      contextDependent: true,
    },
    zoomable: { ...FRAME_PROP_CONTRACT.zoomable, default: true },
  },
  events: [
    {
      name: "met-figure-open",
      description: "Fired when the lightbox opens.",
      detail: "{ index: number }",
    },
    {
      name: "met-figure-close",
      description: "Fired when the lightbox closes.",
      detail: "{ index: number }",
    },
    {
      name: "met-figure-request-open",
      description:
        "Fired whenever something would open this Figure's lightbox, before it actually does. A FigureGrid that owns this Figure as a direct child (design.md §31) calls preventDefault() and opens its own shared gallery instead.",
      detail: "{}",
      cancelable: true,
    },
    {
      name: "met-figure-state-change",
      description:
        "Fired on initial readiness and whenever this Figure's gallery-relevant resolved state changes (src, alt, ratio, lightbox/zoomable/maxZoom, ...). See shared/figureDescriptor.ts for the full FigureDescriptor shape.",
      detail: "FigureDescriptor",
    },
    {
      name: "met-figure-metrics",
      description:
        "Fired once this Figure's underlying image's natural pixel dimensions are known.",
      detail:
        "{ naturalWidth: number; naturalHeight: number; aspectRatio: number }",
    },
  ],
  cssParts: [
    {
      name: "media",
      description: "The clickable/non-interactive media wrapper.",
    },
    { name: "image", description: "The `<img>` element itself." },
    {
      name: "badge",
      description: "The label on the image, when `badge` is set.",
    },
    { name: "caption", description: "The `<figcaption>` element." },
    {
      name: "lightbox",
      description:
        "The lightbox's own `<dialog>` element, present only while the lightbox is open (see `shared/Lightbox.tsx`).",
    },
    {
      name: "lightbox-frame",
      description: "The lightbox's image+caption `<figure>` wrapper.",
    },
    {
      name: "lightbox-image",
      description: "The full-resolution `<img>` shown inside the lightbox.",
    },
    {
      name: "lightbox-caption",
      description: "The lightbox's own `<figcaption>`, when shown.",
    },
    {
      name: "lightbox-close",
      description: "The lightbox's close button.",
    },
  ],
});
