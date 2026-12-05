import type { FrameProps } from "../shared/frameProps";
import type { PropContractEntry } from "./componentContract";

/**
 * Contract metadata for `FrameProps` - the styling/behavior props Figure
 * and FigureGrid declare identically (see shared/frameProps.ts). Single
 * source of truth spread into both `figureContract.props` and
 * `figureGridContract.props`.
 *
 * Values reflect `FigureGrid.tsx`'s current runtime behavior specifically
 * (`captionAlign`/`variant`/`hoverEffect` unset, `loadAnimation: "none"`,
 * `lightbox`/`zoomable: false`) - `figureGridContract` spreads this
 * object as-is. `Figure.tsx` has since adopted design.md §19's
 * redesigned baseline for `captionAlign`/`loadAnimation`/`lightbox`/
 * `zoomable` (architecture overhaul phase 4b); `figureContract`
 * overrides just those four entries' `default` after spreading this
 * object rather than changing them here, since changing them here would
 * make FRAME_PROP_CONTRACT lie about FigureGrid's still-unchanged actual
 * behavior - see figure.contract.ts's own header comment. FigureGrid
 * adopting the same baseline is separate, later work; this shared object
 * changes then, not before.
 */
export const FRAME_PROP_CONTRACT = {
  captionAlign: {
    attribute: "caption-align",
    kind: "enum",
    values: ["left", "center", "right", "justify"],
    configurableDefault: true,
    inheritable: true,
    security: "none",
    description:
      'Text alignment for the title/caption block. "justify" stretches every line but the last to fill the caption\'s full width.',
  },
  captionStyle: {
    attribute: "caption-style",
    kind: "enum",
    values: [
      "default",
      "minimal",
      "badge",
      "quote",
      "eyebrow",
      "underline",
      "serif",
      "boxed",
    ],
    default: "default",
    configurableDefault: true,
    inheritable: true,
    security: "none",
    description: "Visual treatment of the title/caption block.",
  },
  captionTextWrap: {
    attribute: "caption-text-wrap",
    kind: "enum",
    values: ["wrap", "balance", "pretty", "stable", "nowrap"],
    default: "pretty",
    configurableDefault: true,
    inheritable: true,
    security: "none",
    description:
      'CSS `text-wrap` for the title/caption block, independent of `captionAlign` - "wrap" (default), "balance", "pretty", "stable", or "nowrap".',
  },
  captionJustify: {
    attribute: "caption-justify",
    kind: "enum",
    values: ["responsive", "always"],
    default: "responsive",
    configurableDefault: true,
    inheritable: true,
    security: "none",
    description:
      'With `captionAlign="justify"`: `"responsive"` (default) justifies (and hyphenates) the caption wherever it is wide enough to read well, falling back to start alignment in a very narrow figure (under about 18rem, e.g. a 320px phone) where even hyphenated justification opens gaps between words; `"always"` justifies at every width.',
  },
  captionMinWidth: {
    attribute: "caption-min-width",
    kind: "number",
    default: 320,
    min: 0,
    configurableDefault: true,
    inheritable: true,
    security: "none",
    description:
      "Responsive reading-width floor (px) for the caption/text area whenever a caption is present. Widens the caption column when room allows - never enlarges the configured media width.",
  },
  captionPosition: {
    attribute: "caption-position",
    kind: "enum",
    values: ["top", "bottom"],
    default: "bottom",
    configurableDefault: true,
    inheritable: true,
    security: "none",
    description: "Whether the caption renders above or below the media.",
  },
  captionDivider: {
    attribute: "caption-divider",
    kind: "enum",
    values: ["auto", "none", "line"],
    default: "auto",
    configurableDefault: true,
    inheritable: true,
    security: "none",
    description:
      'Boundary line between media and caption. "auto" (default): shown for variant="modern", hidden otherwise. "none": always suppressed. "line": shown whenever the caption occupies its own distinct section - suppressed regardless of this value when the caption is overlaid on the media (captionOverlay/"always"/"hover") or variant="quiet" (zero chrome by design), since neither has a separate caption section for a divider to bound.',
  },
  modifiers: {
    attribute: "modifiers",
    kind: "string",
    configurableDefault: false,
    inheritable: false,
    security: "plain-text",
    description:
      "Legacy space-separated modifier tokens - still fully supported. Prefer the dedicated props for new content.",
  },
  variant: {
    attribute: "variant",
    kind: "enum",
    values: ["outline", "card", "frame", "quiet", "modern"],
    configurableDefault: true,
    inheritable: true,
    security: "none",
    description:
      'Visual chrome preset. "quiet" is Figure-only (warned at runtime on FigureGrid). "modern" (a restrained academic card) applies per-item on FigureGrid rather than wrapping the whole collection - automatically for both legacy images[] entries and slotted <met-figure> children.',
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
    default: "none",
    configurableDefault: true,
    inheritable: true,
    security: "none",
    description: "Drop-shadow strength.",
  },
  accentColor: {
    attribute: "accent-color",
    kind: "string",
    configurableDefault: true,
    inheritable: true,
    security: "plain-text",
    description:
      "Any CSS color - used for links, glow, badge/eyebrow/underline/quote accents.",
  },
  background: {
    attribute: "background",
    kind: "string",
    configurableDefault: true,
    inheritable: true,
    security: "plain-text",
    description: "Any CSS color - media placeholder background.",
  },
  borderWidth: {
    attribute: "border-width",
    kind: "number",
    default: 0,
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
    default: 0.08,
    min: 0,
    max: 1,
    configurableDefault: true,
    inheritable: true,
    security: "none",
    description: "Multiplies `borderColor`'s alpha (0-1).",
  },
  hoverEffect: {
    attribute: "hover-effect",
    kind: "string",
    configurableDefault: true,
    inheritable: true,
    security: "plain-text",
    description:
      "Space-separated hover effects to combine: zoom, lift, glow, brighten, desaturate.",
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
  loadAnimation: {
    attribute: "load-animation",
    kind: "enum",
    values: ["none", "fade", "fade-up", "fade-scale", "zoom-in"],
    default: "none",
    configurableDefault: true,
    inheritable: true,
    security: "none",
    description: "Entrance animation played once on scroll into view.",
  },
  lightbox: {
    attribute: "lightbox",
    kind: "boolean",
    default: false,
    configurableDefault: true,
    inheritable: true,
    security: "none",
    description: "Click to open a full-size dismissable overlay.",
  },
  zoomable: {
    attribute: "zoomable",
    kind: "boolean",
    default: false,
    configurableDefault: true,
    inheritable: true,
    security: "none",
    description:
      "Mousewheel zoom + drag-to-pan inside the lightbox. Only meaningful together with `lightbox`.",
  },
  clickAction: {
    attribute: "click-action",
    kind: "enum",
    values: ["none", "lightbox"],
    deprecated: "lightbox",
    configurableDefault: false,
    inheritable: false,
    security: "none",
    description:
      "Deprecated: use the `lightbox` boolean prop instead. Still fully supported for already-published content.",
  },
  zoomPan: {
    attribute: "zoom-pan",
    kind: "boolean",
    deprecated: "zoomable",
    configurableDefault: false,
    inheritable: false,
    security: "none",
    description:
      "Deprecated: use the `zoomable` boolean prop instead. Still fully supported for already-published content.",
  },
  maxZoom: {
    attribute: "max-zoom",
    kind: "number",
    default: 4,
    min: 1,
    configurableDefault: true,
    inheritable: true,
    security: "none",
    description:
      "Maximum mousewheel zoom multiplier. Only applies when `zoomable` is true.",
  },
} satisfies {
  [K in keyof FrameProps]-?: PropContractEntry<
    Exclude<FrameProps[K], undefined>
  >;
};

/**
 * `FRAME_PROP_CONTRACT` with every entry's `inheritable` forced to
 * `false`. FigureGrid re-declares the same prop *names* as Figure for
 * its own collection-level styling (its own caption alignment, its own
 * lightbox toggle, etc.) - those are not props a child Figure inherits
 * *from* FigureGrid, so `inheritable` (which describes whether a prop
 * may be set through a collection-default mechanism like
 * `figureDefaults`) does not apply to FigureGrid's own copy of these
 * keys the way it does to Figure's.
 */
export function withoutInheritance<T extends Record<string, PropContractEntry>>(
  entries: T,
): T {
  return Object.fromEntries(
    Object.entries(entries).map(([key, entry]) => [
      key,
      { ...entry, inheritable: false },
    ]),
  ) as T;
}

/**
 * The two server-side image-delivery props every image component shares
 * (figure, card, carousel slide, logo). Read only by the DokuWiki plugin
 * (inc/image/, docs/IMAGE_OPTIMIZATION.md): the browser components never
 * see them, which is why they are not part of any component's props type.
 */
export const IMAGE_DELIVERY_PROP_CONTRACT = {
  imageOptimize: {
    attribute: "image-optimize",
    kind: "enum",
    values: ["auto", "off"],
    default: "auto",
    configurableDefault: false,
    inheritable: false,
    security: "none",
    description:
      "Server-side responsive delivery (DokuWiki): `auto` serves AVIF/WebP copies at several widths, with the original as the fallback; `off` serves only the image as uploaded.",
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
      "How faithful the optimized copies are: `auto` picks by content (photo or graphic), `high` trades bytes for quality, `lossless` keeps every pixel (WebP) or near enough (AVIF) - for data plots and screenshots.",
  },
} satisfies Record<string, PropContractEntry>;
