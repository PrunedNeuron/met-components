import type { CaptionStyle } from "./RichCaption";
import type { AnimationStyle } from "./useEntranceAnimation";

/**
 * The styling/behavior props Figure and FigureGrid declare identically -
 * the single source of truth for both the TypeScript prop type (spread
 * into FigureProps/FigureGridProps) and the r2wc attribute schema (spread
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
 *
 * Every `@default` documented below is the hardcoded literal in
 * shared/componentDefaults.ts - the actual value a component uses when a
 * prop is left unset is that literal, possibly overridden by
 * build.config.yaml's `defaults.*` section, possibly overridden again by
 * a deployed runtime `config.yaml` (shared/runtimeConfig.ts). The
 * `@default` here always describes the out-of-the-box literal, since
 * that's what's actually documented/versioned in this repo.
 */
export type FrameProps = {
  /**
   * Text alignment for the title/caption block.
   * @default "left"
   */
  captionAlign?: "left" | "center" | "right";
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
   * Minimum reading width (px) applied to the whole figure whenever a
   * caption is present.
   * @default 320
   */
  captionMinWidth?: number;
  /** Whether the caption renders above or below the media. */
  captionPosition?: "top" | "bottom";
  /**
   * Legacy space-separated modifier tokens (still fully supported):
   * `natural`, `fit`, `outline`, `overlay`, `reveal`, `card`, `frame`,
   * `quiet`, `float-left`, `float-right`, `caption-top`, `side`,
   * `full-bleed`. Prefer the dedicated props above for new content.
   */
  modifiers?: string;
  /** Visual chrome preset. `"quiet"` is Figure-only (warned at runtime on FigureGrid). */
  variant?: "outline" | "card" | "frame" | "quiet";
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
   * @default "fade-up"
   */
  loadAnimation?: AnimationStyle;
  // lightbox/zoomable are bare boolean toggles that replace the legacy
  // clickAction/zoomPan string props below - unlike this project's other
  // compatibility layers (tag aliases, modifiers strings), these two are
  // planned for eventual removal; see DEPRECATIONS.md.
  /**
   * Click to open a full-size dismissable overlay.
   * @default true
   */
  lightbox?: boolean;
  /**
   * Mousewheel zoom + drag-to-pan inside the lightbox. Only meaningful
   * together with `lightbox`.
   * @default true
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

/** The matching r2wc attribute-type schema for FrameProps above. */
export const FRAME_PROP_SCHEMA = {
  captionAlign: "string",
  captionStyle: "string",
  captionMinWidth: "number",
  captionPosition: "string",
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
