import type { CaptionStyle } from "./RichCaption";
import type { AnimationStyle } from "./useEntranceAnimation";

/**
 * The ~21 props Figure and FigureGrid declare identically - confirmed by
 * direct comparison of their .element.ts prop schemas this session
 * (radius, shadow, accentColor, background, borderWidth, borderColor,
 * borderOpacity, hoverEffect, hoverIntensity, hoverDuration,
 * loadAnimation, clickAction, zoomPan, maxZoom, captionAlign,
 * captionStyle, captionMinWidth, title, caption, width, modifiers are
 * byte-for-byte the same in both). This is the single source of truth
 * for BOTH the TypeScript prop type (spread into FigureProps/
 * FigureGridProps below) and the r2wc attribute schema (spread into
 * Figure.element.ts/FigureGrid.element.ts) - previously each of those
 * four places had its own independently-maintained copy of this same
 * list, exactly the "same change needed in four places" duplication
 * this refactor exists to remove. See PROJECT_PLAN.md §5 Phase 2.
 *
 * Deliberately does NOT include `title`/`caption`/`width` even though
 * those are ALSO identical between the two - they're common enough
 * concepts across many possible future components (Carousel, if it
 * returns; any future media component) that bundling them into a
 * "figure frame" grouping specifically would be the wrong abstraction
 * boundary. What IS bundled here is specifically the STYLING/behavior
 * token surface - the part that's duplicated BECAUSE Figure and
 * FigureGrid share a rendering frame (the lightbox, the design tokens),
 * not because every media-ish component happens to want a caption.
 *
 * `captionPosition` and `variant` (added Phase 2b) are discoverable,
 * autocomplete-friendly alternatives to writing the corresponding
 * `modifiers="..."` token by hand - see each field's own doc comment.
 * `modifiers` itself stays fully supported, unchanged, indefinitely -
 * these are additive, not a replacement, for exactly the same
 * already-published-content reason Phase 1's tag-name aliasing exists.
 */
export type FrameProps = {
  /** Text alignment for the title/caption block. */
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
  // Whether the caption renders above or below the media - the same
  // "top"/"bottom" choice the legacy `modifiers="caption-top"` token
  // controls, as a real, discoverable, autocomplete-friendly prop
  // instead of a string token to memorize. Purely additive: setting
  // BOTH this and `modifiers="caption-top"` is redundant but harmless
  // (they resolve to the identical CSS class either way) - existing
  // pages using the modifiers string are completely unaffected, this is
  // simply the recommended way to write the same thing going forward.
  // See PROJECT_PLAN.md §5 Phase 2b.
  /** Whether the caption renders above or below the media. */
  captionPosition?: "top" | "bottom";
  /**
   * Legacy space-separated modifier tokens (still fully supported):
   * `natural`, `fit`, `outline`, `overlay`, `reveal`, `card`, `frame`,
   * `quiet`, `float-left`, `float-right`, `caption-top`, `side`,
   * `full-bleed`. Prefer the dedicated props above for new content.
   */
  modifiers?: string;
  // The same relationship as captionPosition above, for the visual
  // chrome preset previously only reachable via modifiers="card" (etc.)
  // - "quiet" is valid for Figure but not FigureGrid (FigureGrid has no
  // equivalent modifier); passing it there is warned about at runtime by
  // parseModifiers, the same way modifiers="quiet" already is today, not
  // silently accepted.
  /** Visual chrome preset. `"quiet"` is Figure-only. */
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
   * @default "none"
   */
  loadAnimation?: AnimationStyle;
  // Bare boolean attributes, matching how zoomable/lightbox actually read
  // as toggles rather than a value to choose from a small set of strings
  // - `<met-figure lightbox zoomable>` rather than `<met-figure
  // click-action="lightbox" zoom-pan>`. Both are purely additive: the
  // legacy string/boolean props below (`clickAction`, `zoomPan`) keep
  // working completely unchanged for already-published content, and are
  // still what these two resolve to internally.
  //
  // These two ARE planned for eventual removal, unlike this project's
  // other compatibility layers (tag aliases, `modifiers="..."`) which
  // stay supported permanently by explicit project policy - see
  // DEPRECATIONS.md for the one place that distinction (and the actual
  // removal criteria) is tracked, rather than scattered across prop
  // comments.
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
