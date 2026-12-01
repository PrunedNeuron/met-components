import type { CaptionStyle } from "./RichCaption";
import type { AnimationStyle } from "./useEntranceAnimation";

/**
 * The styling/behavior props Figure and FigureGrid declare identically -
 * the single source of truth for both the TypeScript prop type (spread
 * into FigureProps/FigureGridProps) and the attribute-coercion schema (spread
 * into each component's .element.ts), so a new shared prop only needs
 * adding here once.
 *
 * Deliberately excludes `title`/`caption`/`width`, which are also
 * identical between the two but are common concepts for any future
 * media-ish component - this bundles specifically the styling/behavior
 * surface that's shared because Figure and FigureGrid share a rendering
 * frame (the lightbox, the design tokens).
 *
 * `captionPosition` and `variant` are discoverable, autocomplete-friendly
 * alternatives to the corresponding `modifiers="..."` token - purely
 * additive; `modifiers` keeps working unchanged.
 */
export type FrameProps = {
  /**
   * Text alignment for the title/caption block. `"justify"` stretches
   * every line but the last to fill the caption's full width - most
   * useful for a longer, multi-line caption where ragged line lengths
   * would otherwise look uneven; a short one-line caption looks
   * identical to `"left"` either way, since there's no ragged edge to
   * straighten. Pairs well with `captionTextWrap="pretty"`, which avoids
   * the short, awkward last line justify alone can leave dangling.
   */
  captionAlign?: "left" | "center" | "right" | "justify";
  /**
   * Visual treatment of the title/caption: `default` (inline
   * "**Title**: caption"), `minimal` (quiet, low-opacity), `badge`
   * (filled accent-colored pill), `quote` (accent border bar), `eyebrow`
   * (small letter-spaced kicker above the caption), `underline`
   * (colored rule under the title), `serif` (academic-journal serif
   * type), or `boxed` (bordered, shaded panel).
   * @default "default"
   */
  captionStyle?: CaptionStyle;
  /**
   * CSS `text-wrap` for the title/caption block - controls how lines
   * break, independent of `captionAlign`. `"wrap"` (default): ordinary
   * greedy wrapping. `"balance"`: evens out line lengths across the
   * whole block (browsers cap this at a handful of lines - long captions
   * quietly fall back to `"wrap"`). `"pretty"`: a slower algorithm that
   * mainly avoids leaving a short "orphan" word alone on the last line -
   * the best default for a longer, multi-line caption. `"stable"`: like
   * `"wrap"`, but never reflows already-wrapped earlier lines as more
   * text is appended (useful for a caption that streams/updates in
   * place). `"nowrap"`: forces the whole block onto one line, overflowing
   * rather than wrapping. Unsupported values (and unsupported browsers)
   * fall back to the browser's own ordinary wrapping - never breaking
   * layout.
   * @default "wrap"
   */
  captionTextWrap?: "wrap" | "balance" | "pretty" | "stable" | "nowrap";
  /**
   * With `captionAlign="justify"`: `"responsive"` (default) justifies (and
   * hyphenates) the caption wherever it's wide enough to read well - in a
   * very narrow figure (under about 18rem, e.g. a 320px phone) it falls
   * back to start alignment, since even hyphenated justification opens
   * gaps between words there.
   * `"always"` justifies at every width.
   * @default "responsive"
   */
  captionJustify?: "responsive" | "always";
  /**
   * Responsive reading-width floor (px) for the caption/text area,
   * applied whenever a caption is present — widens the caption column
   * (and the figure around it) up to this value when the container has
   * room, but never enlarges the configured media (`width`) itself; the
   * image stays at its own size, centered within the wider figure. Has
   * no effect when `<= width` (nothing to widen past), and `0` disables
   * the floor entirely.
   * @default 320
   */
  captionMinWidth?: number;
  /** Whether the caption renders above or below the media. */
  captionPosition?: "top" | "bottom";
  /**
   * Boundary line between media and caption. `"auto"` (default): shown
   * for `variant="modern"`, hidden otherwise. `"none"`: always
   * suppressed. `"line"`: shown whenever the caption occupies its own
   * distinct section — suppressed regardless of this value when the
   * caption is overlaid on the media (`captionOverlay`/`"always"`/`"hover"`)
   * or `variant="quiet"` (zero chrome by design), since neither has a
   * separate caption section for a divider to bound.
   * @default "auto"
   */
  captionDivider?: "auto" | "none" | "line";
  /**
   * Legacy space-separated modifier tokens (still fully supported):
   * `natural`, `fit`, `outline`, `overlay`, `reveal`, `card`, `frame`,
   * `quiet`, `float-left`, `float-right`, `caption-top`, `side`,
   * `full-bleed`. Prefer the dedicated props above for new content.
   */
  modifiers?: string;
  /**
   * Visual chrome preset. `"quiet"` is Figure-only (warned at runtime on
   * FigureGrid). `"modern"` — a restrained academic card (soft secondary
   * surface, thin border, clipped media, subtle shadow, padded muted
   * caption) — applies per-item on FigureGrid rather than wrapping the
   * whole collection in one card: for both legacy `images[]` entries and
   * slotted `<met figure>` children automatically, unless a child (or
   * `figureDefaults.variant`) sets its own `variant` explicitly, which
   * always wins.
   */
  variant?: "outline" | "card" | "frame" | "quiet" | "modern";
  /** Corner rounding, in px. */
  radius?: number;
  /** Drop-shadow strength. */
  shadow?: "none" | "soft" | "medium" | "strong";
  /** Any CSS color — used for links, glow, badge/eyebrow/underline/quote accents. */
  accentColor?: string;
  /** Any CSS color — media placeholder background. */
  background?: string;
  /** Border width, in px. */
  borderWidth?: number;
  /** Any CSS color. */
  borderColor?: string;
  /** Multiplies `borderColor`'s alpha (0–1). */
  borderOpacity?: number;
  /**
   * Space-separated hover effects to combine: `zoom`, `lift`, `glow`,
   * `brighten`, `desaturate`.
   */
  hoverEffect?: string;
  /**
   * Multiplier for hover-effect strength — 0.5 = half as pronounced, 2 = double.
   * @default 1
   */
  hoverIntensity?: number;
  /** Transition speed for `hoverEffect`, in seconds. */
  hoverDuration?: number;
  /**
   * Entrance animation played once on scroll into view.
   * @default "none"
   */
  loadAnimation?: AnimationStyle;
  // lightbox/zoomable are bare boolean toggles that replace the legacy
  // clickAction/zoomPan string props below - unlike this project's other
  // compatibility layers (tag aliases, modifiers strings), these two are
  // planned for eventual removal; see DEPRECATIONS.md.
  /**
   * Click to open a full-size dismissable overlay.
   * @default false
   */
  lightbox?: boolean;
  /**
   * Mousewheel zoom + drag-to-pan inside the lightbox. Only meaningful
   * together with `lightbox`.
   * @default false
   */
  zoomable?: boolean;
  /**
   * @deprecated Use the `lightbox` boolean prop instead
   * (`<met-figure lightbox>`) - reads better as a bare toggle than a
   * string value with only one meaningful non-default setting. Still
   * fully supported, unchanged, for already-published content: see
   * DEPRECATIONS.md.
   */
  clickAction?: "none" | "lightbox";
  /**
   * @deprecated Use the `zoomable` boolean prop instead
   * (`<met-figure zoomable>`) - same toggle, a clearer name. Still fully
   * supported, unchanged, for already-published content: see
   * DEPRECATIONS.md.
   */
  zoomPan?: boolean;
  /**
   * Maximum mousewheel zoom multiplier. Only applies when `zoomable` is true.
   * @default 4
   */
  maxZoom?: number;
};

/** The matching attribute-coercion schema for FrameProps above. */
export const FRAME_PROP_SCHEMA = {
  captionAlign: "string",
  captionStyle: "string",
  captionTextWrap: "string",
  captionJustify: "string",
  captionMinWidth: "number",
  captionPosition: "string",
  captionDivider: "string",
  modifiers: "string",
  variant: "string",
  radius: "number",
  shadow: "string",
  accentColor: "string",
  background: "string",
  borderWidth: "number",
  borderColor: "string",
  borderOpacity: "number",
  hoverEffect: "string",
  hoverIntensity: "number",
  hoverDuration: "number",
  loadAnimation: "string",
  lightbox: "boolean",
  zoomable: "boolean",
  clickAction: "string",
  zoomPan: "boolean",
  maxZoom: "number",
} as const;
