import type { CSSProperties } from "react";
import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import type { SchemaIdProps } from "../../contracts/structuredData.shared";
import type { BadgePosition, BadgeVariant } from "../../shared/badge";
import { captionClassName } from "../../shared/captionClassName";
import { resolveSpacing } from "../../shared/cssLength";
import { parseAspectRatio } from "../../shared/cssValue";
import { isPositive, makeVarSetter } from "../../shared/cssVars";
import { FIGURE_REQUEST_OPEN_EVENT } from "../../shared/figureEvents";
import type { FrameProps } from "../../shared/frameProps";
import { buildFrameStyleVars } from "../../shared/frameStyleVars";
import { dispatchHostEvent } from "../../shared/hostEvents";
import { ImageBadge } from "../../shared/ImageBadge";
import { Search } from "../../shared/icons/react";
import type { JustifiedBox } from "../../shared/justifiedLayout";
import { Lightbox } from "../../shared/Lightbox";
import {
  addKnownModifier,
  applyCaptionPositionAndOverlayModifiers,
  parseModifiers,
} from "../../shared/modifiers";
import { toPlainText } from "../../shared/plainText";
import type { CaptionStyle } from "../../shared/RichCaption";
import { RichCaption } from "../../shared/RichCaption";
import {
  resolveFigureAlt,
  warnIfMissingFigureAltText,
} from "../../shared/resolveFigureAlt";
import { resolveLightboxIntent } from "../../shared/resolveFigureLightbox";
import { isSafeUrl } from "../../shared/urlSafety";
import { useAttributionHtml } from "../../shared/useAttributionHtml";
import { useCaptionHtml } from "../../shared/useCaptionHtml";
import { useDiagnostic } from "../../shared/useDiagnostic";
import { useElementWidth } from "../../shared/useElementWidth";
import type { AnimationStyle } from "../../shared/useEntranceAnimation";
import { useEntranceAnimation } from "../../shared/useEntranceAnimation";
import { useFigureChildren } from "../../shared/useFigureChildren";
import { useImageLoadStatus } from "../../shared/useImageLoadStatus";
import { useJustifiedLayout } from "../../shared/useJustifiedLayout";
import { useLightboxState } from "../../shared/useLightboxState";
import { DEFAULT_MAX_ZOOM } from "../../shared/useLightboxZoom";
import type { RowBalanceBox } from "../../shared/useRowBalanceLayout";
import { useRowBalanceLayout } from "../../shared/useRowBalanceLayout";
import {
  type InheritableFigureDefaults,
  parseFigureDefaults,
} from "./figureDefaults.schema";
import { parseFigureSpecs } from "./figureSpec.schema";

// Spacing between items, shared by every layout. The justified and row
// layouts pack rows in JavaScript and need it in pixels: `useGapPx` reads
// the rendered gap back from the items list, so the math and the CSS always
// agree, whatever unit or preset the author chose.
const GAP_PRESETS = {
  none: "0px",
  xs: "0.25rem",
  sm: "0.4rem",
  md: "0.65rem",
  lg: "1rem",
  xl: "1.5rem",
  "2xl": "2.25rem",
} as const;
const DEFAULT_GAP_REM = 0.65;

/**
 * The rendered column gap in pixels. A computed `column-gap` keeps
 * percentages (and percentage `calc()`s) unresolved, so those are resolved
 * by sizing a throwaway child to the same value: a percentage width on a
 * child resolves against the same content box the gap does. The probe is
 * added and removed in one synchronous layout read - never painted.
 */
function resolveGapPx(container: HTMLElement): number {
  const gap = getComputedStyle(container).columnGap;
  if (gap.endsWith("px")) return Number.parseFloat(gap);
  const probe = document.createElement("li");
  probe.setAttribute("aria-hidden", "true");
  probe.style.cssText = `flex:none;inline-size:${gap};block-size:0;margin:0;padding:0;border:0;visibility:hidden;list-style:none;`;
  container.appendChild(probe);
  const px = probe.getBoundingClientRect().width;
  probe.remove();
  return gap === "normal" ? 0 : px;
}

function rootFontPx(): number {
  if (typeof document === "undefined") return 16;
  return (
    Number.parseFloat(getComputedStyle(document.documentElement).fontSize) || 16
  );
}
// `targetRowHeight`'s own built-in default - `layout="justified"`'s own
// solved-for target row height. `layout="row"` has no equivalent fixed/
// target height anymore - see useRowBalanceLayout.ts: every item's own
// TOTAL rendered height (image + caption) is solved to match, not preset.
const DEFAULT_JUSTIFIED_ROW_HEIGHT = 220;

/** `scroll-below` breakpoints, in rem. */
const SCROLL_BREAKPOINTS_REM: Record<string, number> = {
  sm: 30,
  md: 40,
  lg: 48,
};

// Pure layout/style modifiers only - see Figure.tsx for the same
// trigger-based split (modifiers = static, hoverEffect = hover,
// loadAnimation = scroll, clickAction = click).
const KNOWN_MODIFIERS = ["outline", "card", "frame", "caption-top"] as const;

const KNOWN_HOVER_EFFECTS = ["zoom"] as const;

// Per-item modifiers for a single legacy `images[]` entry's own <figure> -
// a deliberately separate, smaller namespace from KNOWN_MODIFIERS above
// (which is grid-wide: outline/card/frame apply to the whole collection,
// never to one image). "caption-top" appears in both lists on purpose -
// same token, two different scopes (the shared collection caption's
// position vs. one image's own caption position), never applied to the
// same element.
const ITEM_KNOWN_MODIFIERS = ["overlay", "reveal", "caption-top"] as const;

// Caps the stagger spread so a grid of 20+ images doesn't make someone
// wait through a long tail of delayed reveals - beyond this many items,
// later ones animate at the same delay as the last staggered one instead
// of getting progressively later.
const MAX_STAGGERED_ITEMS = 8;
const STAGGER_STEP_SECONDS = 0.06;

export type FigureSpec = {
  /** Image URL — any format the browser supports. */
  src: string;
  /**
   * Accessible alt text. Falls back to a plain-text derivation of
   * `caption`, then `title`, if either is given and `alt` itself is
   * omitted — the same fallback a standalone/nested `<met-figure>` with
   * identical props applies (see `shared/resolveFigureAlt.ts`). An
   * explicit `alt=""` is respected as a real, deliberate empty value.
   */
  alt?: string;
  /**
   * Marks the image as purely decorative for assistive technology — the
   * rendered `<img>` always gets `alt=""`, regardless of what
   * `alt`/`caption`/`title` would otherwise resolve to, and this also
   * suppresses the dev-time "missing accessible text" warning. Use only
   * when the image conveys no information a screen-reader user would
   * need beyond what the surrounding text/caption already says.
   */
  decorative?: boolean;
  /** Separate, higher-resolution image shown only in the gallery lightbox. */
  fullSrc?: string;
  /** CSS `aspect-ratio` for this thumbnail, e.g. `"16/9"` — see Figure's own `ratio` prop. Unset (the default) never crops - the thumbnail renders at its own natural aspect ratio, as today. */
  ratio?: string;
  /** Wraps this thumbnail in a link. Ignored when this item is lightbox-interactive (own `lightbox`, `figureDefaults.lightbox`, or the grid's own `lightbox`) — see Figure's own `href` prop. */
  href?: string;
  /** Opts this one item in/out of the shared gallery, overriding `figureDefaults.lightbox` and the grid's own `lightbox`/`clickAction`. A non-participating item never renders a lightbox trigger and is skipped by the gallery's index/navigation. */
  lightbox?: boolean;
  /** Overrides this item's zoom behavior once the gallery lightbox is open — see Figure's own `zoomable` prop. */
  zoomable?: boolean;
  /** Overrides this item's maximum lightbox zoom — see Figure's own `maxZoom` prop. */
  maxZoom?: number;
  /** Whether/how this item's caption floats over the thumbnail instead of sitting below it — see Figure's own `captionOverlay` prop. */
  captionOverlay?: "none" | "always" | "hover";
  /** A short label on this thumbnail — see Figure's own `badge` props. */
  badge?: string;
  badgeVariant?: BadgeVariant;
  badgePosition?: BadgePosition;
  badgeInset?: string;
  /** Whether this item's own caption renders above or below its thumbnail — distinct from the grid-level `captionPosition`, which only affects the shared collection caption. */
  captionPosition?: "top" | "bottom";
  /** Opts this item's gallery-lightbox caption back on — see Figure's own `showLightboxCaption` prop. */
  showLightboxCaption?: boolean;
  /**
   * Standard HTML `srcset` for this thumbnail — see Figure's own `srcset`
   * prop for the full explanation. Applies to the grid thumbnail only,
   * never the gallery lightbox (which always shows `fullSrc`/`src`).
   */
  srcset?: string;
  /** Standard HTML `sizes`, paired with a width-descriptor `srcset` above. */
  sizes?: string;
  /**
   * Hints the browser's fetch scheduling priority for this thumbnail
   * (`HTMLImageElement.fetchPriority`) — see Figure's own `fetchPriority`
   * prop for the full explanation.
   */
  fetchPriority?: "high" | "low" | "auto";
  /** Per-image width override, in px - wins over either layout mode's own sizing. */
  width?: number; // px
  /** Per-image height override, in px. */
  height?: number; // px
  /**
   * The underlying image file's real pixel width - only meaningful
   * together with `intrinsicHeight`. Not used for on-page sizing the way
   * `width`/`height` are (see those) - its only consumer is
   * `layout="justified"`, which needs each image's real aspect ratio
   * before any of them have actually loaded. Falls back to `width`/
   * `height` (if both given) when omitted, then to a plain square -
   * see FigureGrid.tsx's own `figureSpecRatio`.
   */
  intrinsicWidth?: number;
  /** The underlying image file's real pixel height - see `intrinsicWidth`. */
  intrinsicHeight?: number;
  /** Per-image title, independent of the grid's shared caption. */
  title?: string;
  /** Per-image caption, independent of the grid's shared caption. */
  caption?: string;
  captionAlign?: "left" | "center" | "right" | "justify";
  captionStyle?: CaptionStyle;
  captionTextWrap?: "wrap" | "balance" | "pretty" | "stable" | "nowrap";
  captionJustify?: "responsive" | "always";
  /** Overrides this image's gallery-lightbox caption. `"false"` hides it entirely. */
  lightboxCaption?: string;
  /** Hides this image's gallery-lightbox caption entirely. */
  hideLightboxCaption?: boolean;
  /** Where this image originates from — see Figure's own `source` prop. */
  source?: string;
  /** Who to credit for this image — see Figure's own `credit` prop. */
  credit?: string;
  /** This image's usage license — see Figure's own `license` prop. */
  license?: string;
};

/**
 * A `FigureSpec`'s aspect ratio for `layout="justified"` - the explicit
 * `ratio` prop (Figure's own equivalent capability), else
 * `intrinsicWidth`/`intrinsicHeight` (its real, authored-for-this-purpose
 * source), else `width`/`height` (already meant as this item's own
 * rendered box, a reasonable stand-in when neither intrinsic dimension
 * was given), else `NaN` - `shared/justifiedLayout.ts`'s own algorithm
 * already treats a non-finite ratio as "unknown," falling back to a
 * plain square there rather than needing that same fallback duplicated
 * here too.
 */
function figureSpecRatio(spec: FigureSpec): number {
  if (spec.ratio) {
    const parsed = parseAspectRatio(spec.ratio);
    if (Number.isFinite(parsed)) return parsed;
  }
  if (spec.intrinsicWidth && spec.intrinsicHeight) {
    return spec.intrinsicWidth / spec.intrinsicHeight;
  }
  if (spec.width && spec.height) {
    return spec.width / spec.height;
  }
  return Number.NaN;
}

export type FigureGridProps = FrameProps &
  SchemaIdProps & {
    /** Description of the gallery for structured data (`ImageGallery.description`); not displayed. */
    description?: string;
    /** Stable native HTML id (a link target for the whole gallery). */
    id?: string;
    /**
     * The images to display, in order (legacy/data API). Ignored when the
     * grid instead has one or more nested `<met-figure>`/`<wiki-figure>`
     * children in its light DOM (design.md §31's slotted-composition
     * grammar) — see `useFigureChildren`. Required only when there are no
     * such children.
     */
    images?: FigureSpec[];
    /**
     * Collection-level defaults applied to nested `<met-figure>` children
     * (slotted composition only - not the legacy `images` array) for any
     * Figure prop they don't already set explicitly. Only Figure props
     * marked `inheritable: true` on `figureContract` participate - see
     * `figureDefaults.schema.ts`'s own header comment for the exact
     * precedence: Figure built-in < runtime Figure default < this <
     * the child's own explicit value.
     */
    figureDefaults?: InheritableFigureDefaults;
    /** Shared title shown for the whole grid. */
    title?: string;
    /** Shared caption shown for the whole grid. */
    caption?: string;
    /** Max width in px. */
    width?: number;
    /**
     * Number of columns in the default `"grid"` layout - a preferred
     * maximum, not a fixed count: a narrow container still wraps to fewer
     * (see `minItemWidth`). `"auto"` drops the column-count formula
     * entirely - every column is exactly `minItemWidth` wide, and however
     * many fit at the container's current width is however many render.
     */
    columns?: number | "auto";
    /**
     * The floor `"grid"` layout's column width never shrinks below (px)
     * before wrapping to fewer columns instead - also the fixed column
     * width when `columns="auto"`.
     * @default 200
     */
    minItemWidth?: number;
    /**
     * Space between images (and between rows/columns), in every layout.
     * Presets `none`, `xs`, `sm`, `md` (default, 0.65rem), `lg`, `xl`,
     * `2xl`; or an exact value: a bare number is pixels (`"12"`), or any
     * CSS length (`"1rem"`, `"2%"`, `"clamp(4px, 1cqi, 16px)"`).
     */
    gap?: string | number;
    /**
     * `"grid"` (default): fixed column count. `"row"`: a single balanced
     * row of complete figures - each image keeps its own real aspect ratio
     * (scaled, never cropped/distorted), each caption is constrained to
     * exactly its own image's width, and every item's TOTAL rendered
     * height (image + caption together) is solved to match, so the row's
     * figures align at both top and bottom even when aspect ratios and
     * caption lengths differ - widths differ between items instead (see
     * `shared/useRowBalanceLayout.ts`). Never wraps by accident; a
     * genuinely narrow container instead falls back to a deliberate
     * one-column stack. `"justified"`: a real justified-gallery algorithm
     * packs images (equal height per row, no caption-height balancing)
     * into as many full-width rows as needed (Flickr-style) - see
     * `shared/justifiedLayout.ts`.
     * @default "grid"
     */
    layout?: "grid" | "row" | "justified" | "masonry" | "strip";
    /**
     * What the grid does in a narrow container (below `scrollBelow`):
     * `"scroll"` (default) turns it into a horizontal, snap-scrolling
     * gallery - each image large, the next one peeking in - instead of
     * shrinking or stacking; `"stack"` stacks the images in one column.
     * `layout="justified"` keeps packing its rows either way.
     * @default "scroll"
     */
    responsive?: "scroll" | "stack";
    /**
     * The grid's own width below which `responsive` applies: `sm` 30rem
     * (phones), `md` 40rem, `lg` 48rem.
     * @default "sm"
     */
    scrollBelow?: "sm" | "md" | "lg";
    /**
     * The justified-gallery row-packing algorithm's target row height, in
     * px - rows are solved to land as close to this as each row's own
     * image aspect ratios allow (see `shared/justifiedLayout.ts`). Only
     * meaningful when `layout="justified"` - `layout="row"` has no
     * equivalent fixed/target height; it solves each item's own total
     * rendered height to match the others instead (see
     * `shared/useRowBalanceLayout.ts`).
     * @default 220
     */
    targetRowHeight?: number; // px
  };

function GridItem({
  animationKey,
  img,
  index,
  displayIndex,
  isLightbox,
  isModern,
  isCaptionDivider,
  loadAnimation,
  justifiedBox,
  rowBox,
  rowItemRef,
  figureDefaults,
  onOpen,
  onNaturalRatio,
}: {
  /** This item's own identity for its entrance animation - the same `src::occurrence` it is keyed by, so each item plays once, new items included. */
  animationKey: string;
  img: FigureSpec;
  index: number;
  /**
   * This item's position within the gallery's lightbox-participating
   * subset (see FigureGrid.tsx's own `galleryIndexForFullIndex`) -
   * `undefined` for a non-participating item (never rendered as a
   * button, so never actually used). Used only for the aria-label's
   * "image N" numbering, matching the "N / count" the lightbox itself
   * will show once open - not `index`, which is this item's position in
   * the full, unfiltered `images[]` array.
   */
  displayIndex: number | undefined;
  /** This item's own resolved lightbox participation - see FigureGrid.tsx's own `resolveLightboxIntent` call. */
  isLightbox: boolean;
  /** Whether the grid's own `variant="modern"` is active - applies the same restrained-academic-card treatment (see Figure.css's `.met-figure--modern`, whose tokens this shares via figure-base.css) to this item's own card, rather than the whole collection. */
  isModern: boolean;
  /** Whether this item should show the media/caption boundary line - see FigureGrid.tsx's own `isCaptionDivider`. Applied only when this item has no overlay caption of its own (checked against the item's own resolved captionOverlay, not the grid-level captionDivider value alone). */
  isCaptionDivider: boolean;
  loadAnimation: AnimationStyle;
  /** `layout="justified"`'s own computed box for this item - see FigureGrid.tsx's own itemRatios/justifiedBoxes. Takes full precedence over `img.width`/`img.height`/`img.ratio` when present. */
  justifiedBox?: JustifiedBox;
  /** `layout="row"`'s own computed box for this item (see `shared/useRowBalanceLayout.ts`) - unlike `justifiedBox`, this only sets the `<li>`'s own width; the image itself is left to the base CSS's own `width:100%; height:auto` (real aspect ratio, never cropped) rather than an explicit height + `object-fit:cover`. */
  rowBox?: RowBalanceBox;
  /** `layout="row"`'s own per-item measurement ref (see `shared/useRowBalanceLayout.ts`'s own `itemRef`) - attached to this same `<li>` so the balancing algorithm can watch its actual total rendered height (image + caption together). */
  rowItemRef?: (node: HTMLElement | null) => void;
  /** Collection-level defaults for this item's own inheritable Figure props - see figureDefaults.schema.ts. Precedence: Figure built-in < this < the item's own explicit value, symmetric with the slotted-composition path's own figureDefaults handling. */
  figureDefaults: InheritableFigureDefaults;
  onOpen: (index: number, trigger: HTMLButtonElement) => void;
  /**
   * Reports this item's own loaded image's real natural aspect ratio -
   * only meaningful (and only ever called) when `img` gave FigureGrid.tsx's
   * own `figureSpecRatio()` nothing to go on (no `ratio`/`intrinsicWidth`+
   * `intrinsicHeight`/`width`+`height`), the same gap a standalone/slotted
   * `<met-figure>` already closes for itself via its own `loadedAspectRatio`
   * state (see Figure.tsx). Without this, a plain legacy `images[]` entry
   * with only `src` permanently reports `NaN` to `layout="row"`'s own
   * balancing algorithm (and `layout="justified"`'s row-packing math),
   * which most authors of that minimal a legacy entry aren't otherwise
   * ever told to work around.
   */
  onNaturalRatio?: (index: number, ratio: number) => void;
}) {
  const delay = Math.min(index, MAX_STAGGERED_ITEMS) * STAGGER_STEP_SECONDS;
  const entranceRef = useEntranceAnimation<HTMLLIElement>(
    loadAnimation,
    delay,
    undefined,
    animationKey,
  );
  // A stable merged ref (not a fresh inline function every render) -
  // `rowItemRef` is itself already a stable, cached-per-index callback
  // (see useRowBalanceLayout.ts's own `itemRef`), so keying this on it
  // (rather than recreating on every render) is what actually lets that
  // stability reach the DOM: a fresh wrapper function every render would
  // make React detach and reattach - so disconnect and re-observe - this
  // item's ResizeObserver on every single render, not just when its
  // underlying node genuinely changes.
  const mergedLiRef = useCallback(
    (node: HTMLLIElement | null) => {
      entranceRef.current = node;
      rowItemRef?.(node);
    },
    [entranceRef, rowItemRef],
  );

  const {
    status: imgStatus,
    setStatus: setImgStatus,
    imgRef,
    plainSrc,
    fail: failImg,
  } = useImageLoadStatus(img.src, !!img.srcset);

  const sizeStyle: CSSProperties = {};
  if (justifiedBox) {
    // Explicit pixel width/height directly on the <img> itself (not a
    // percentage - its wrapping <button>, when isLightbox wraps one, has
    // no explicit height of its own to be a percentage of, only sizing
    // to fit its child in normal block flow) - the <li> below only gets
    // `width` (not `height`) from the same box, matching "row" layout's
    // own established convention (FigureGrid.css: "the fixed height goes
    // on the actual visible image box... not the <li> - the <li> stays
    // content-sized so an optional per-image caption stacks below the
    // image at its own natural height"). object-fit:cover is a safety
    // net for the rare case a real image's own aspect ratio disagrees
    // with the ratio this box was computed from by a rounding hair (or,
    // for a legacy entry with no true intrinsicWidth/Height, the width/
    // height/ratio-override fallback figureSpecRatio() uses instead).
    sizeStyle.width = `${justifiedBox.width}px`;
    sizeStyle.height = `${justifiedBox.height}px`;
    sizeStyle.objectFit = "cover";
  } else {
    if (img.width && Number.isFinite(img.width) && img.width > 0) {
      sizeStyle.width = `${img.width}px`;
    }
    if (img.height && Number.isFinite(img.height) && img.height > 0) {
      sizeStyle.height = `${img.height}px`;
    }
    // Explicit CSS aspect-ratio + object-fit:cover - the standard idiom
    // for "size to this ratio, crop to fill it" - see Figure's own
    // `ratio` prop. Unset by default (no forced aspect-ratio at all),
    // preserving today's natural-aspect-ratio grid/row sizing exactly
    // when no ratio is authored.
    if (img.ratio) {
      sizeStyle.aspectRatio = img.ratio;
      sizeStyle.objectFit = "cover";
    }
  }

  const resolvedAlt = resolveFigureAlt(img);
  warnIfMissingFigureAltText("<met-figure-grid> images[] entry", img);

  // Refuses an unsafe URL scheme before it ever reaches a real <a href> -
  // same policy as Figure.tsx's own safeHref (see urlSafety.ts), applied
  // here too since this is a brand-new field with no prior authoring path
  // to be backward-compatible with.
  const itemHref =
    img.href && isSafeUrl(img.href, false) ? img.href : undefined;
  useDiagnostic(
    "error",
    img.href &&
      !itemHref &&
      `<met-figure-grid>: an images[] entry's href="${img.href}" was dropped - unsafe URL scheme.`,
  );
  // Same mutual-exclusivity as Figure.tsx's own useLink/href handling -
  // a lightbox-interactive item's <button> already owns the click.
  const useLink = !!itemHref && !isLightbox;
  useDiagnostic(
    "warn",
    !!itemHref &&
      isLightbox &&
      '<met-figure-grid>: an images[] entry\'s "href" is ignored when that item is lightbox-interactive - the two are mutually exclusive interactions.',
  );

  const thumbContent =
    imgStatus === "error" ? (
      <div className="met-figure-grid-item__error" role="alert">
        Image failed to load
      </div>
    ) : (
      <>
        <img
          ref={imgRef}
          className={`met-figure-grid-item__img${imgStatus === "loading" ? " met-figure-grid-item__img--loading" : ""}`}
          src={img.src}
          srcSet={plainSrc ? undefined : img.srcset}
          sizes={plainSrc ? undefined : img.sizes}
          alt={resolvedAlt}
          fetchPriority={img.fetchPriority}
          // Native width/height attributes (not just CSS) let the browser
          // reserve this thumbnail's on-page footprint before it
          // downloads, reducing layout shift - see Figure's own
          // intrinsicWidth/intrinsicHeight. Harmless alongside sizeStyle's
          // own explicit CSS width/height (justifiedBox, an author
          // width/height override, or a ratio) - CSS always wins the
          // actual rendered size; these attributes only ever inform the
          // browser's pre-load aspect-ratio guess.
          width={img.intrinsicWidth}
          height={img.intrinsicHeight}
          style={sizeStyle}
          // Lazy, like Figure's own image - except in the justified and row
          // layouts (the only ones passing onNaturalRatio) for an image
          // whose size is unknown: they learn its aspect ratio from its
          // load event, and deferring that would reflow the rows as the
          // reader scrolls. The plain grid layout never needs the ratio,
          // so its images always wait until they near the viewport.
          loading={
            img.fetchPriority === "high"
              ? "eager"
              : onNaturalRatio && !(img.intrinsicWidth && img.intrinsicHeight)
                ? undefined
                : "lazy"
          }
          decoding="async"
          onLoad={(e) => {
            setImgStatus("loaded");
            const target = e.currentTarget;
            if (target.naturalWidth > 0 && target.naturalHeight > 0) {
              onNaturalRatio?.(
                index,
                target.naturalWidth / target.naturalHeight,
              );
            }
          }}
          onError={failImg}
        />
        <ImageBadge
          text={img.badge}
          variant={img.badgeVariant ?? figureDefaults.badgeVariant}
          position={img.badgePosition ?? figureDefaults.badgePosition}
          inset={img.badgeInset ?? figureDefaults.badgeInset}
        />
        {isLightbox && (
          <span className="met-figure-grid-item__zoom-hint">
            <Search size={16} strokeWidth={2} aria-hidden="true" />
          </span>
        )}
      </>
    );

  // A real <button> whenever this item is lightbox-interactive - matches
  // Figure/FigureCore's own media element exactly, including opening the
  // gallery from an error tile (the gallery still lets the reader
  // navigate away from a broken image to a working one).
  const media = isLightbox ? (
    <button
      type="button"
      className="met-figure-grid-item__media"
      aria-label={[
        "View larger",
        resolvedAlt || `image ${(displayIndex ?? index) + 1}`,
        img.badge,
      ]
        .filter(Boolean)
        .join(": ")}
      onClick={(e) => onOpen(index, e.currentTarget)}
    >
      {thumbContent}
    </button>
  ) : (
    <div className="met-figure-grid-item__media">{thumbContent}</div>
  );

  // Independent of the grid-level captionStyle/captionAlign - an image
  // without its own value set falls back to the collection's
  // figureDefaults, then "default"/unset, never to whatever the shared
  // collection caption happens to use (the same two-different-concepts
  // split figureDefaults already establishes for the slotted-composition
  // path - see FigureGrid.tsx's own figureDefaults comment).
  const itemCaptionAlign = img.captionAlign ?? figureDefaults.captionAlign;
  const itemCaptionStyle =
    img.captionStyle ?? figureDefaults.captionStyle ?? "default";
  const itemCaptionTextWrap =
    img.captionTextWrap ?? figureDefaults.captionTextWrap ?? "pretty";
  const itemCaptionJustify =
    img.captionJustify ?? figureDefaults.captionJustify ?? "responsive";
  const itemCaptionOverlay =
    img.captionOverlay ?? figureDefaults.captionOverlay ?? "none";
  const itemCaptionPosition =
    img.captionPosition ?? figureDefaults.captionPosition ?? "bottom";

  const itemApplied = parseModifiers(
    undefined,
    ITEM_KNOWN_MODIFIERS,
    "met-figure-grid (images[] entry)",
  );
  applyCaptionPositionAndOverlayModifiers(itemApplied, {
    captionPosition: itemCaptionPosition,
    captionOverlay: itemCaptionOverlay,
  });
  const isItemCaptionTop = itemApplied.has("caption-top");

  const itemCaptionHtml = useCaptionHtml(
    img.title,
    img.caption,
    itemCaptionStyle,
  );
  const itemAttributionHtml = useAttributionHtml(
    img.source,
    img.credit,
    img.license,
  );
  const hasCaptionContent = Boolean(itemCaptionHtml || itemAttributionHtml);

  const itemClassName = [
    "met-figure-grid-item",
    ...Array.from(itemApplied).map((m) => `met-figure-grid-item--${m}`),
    ...(isLightbox ? ["met-figure-grid-item--lightbox"] : []),
    ...(isModern ? ["met-figure-grid-item--modern"] : []),
    ...(isCaptionDivider && !itemApplied.has("overlay")
      ? ["met-figure-grid-item--caption-divider"]
      : []),
  ].join(" ");

  const captionBlock = hasCaptionContent && (
    <figcaption
      className={captionClassName("met-figure-grid-item__caption", {
        extra: "met-fill-width",
        align: itemCaptionAlign,
        style: itemCaptionStyle,
        wrap: itemCaptionTextWrap,
        justify: itemCaptionJustify,
      })}
    >
      {itemCaptionHtml && <RichCaption html={itemCaptionHtml} as="span" />}
      {itemAttributionHtml && (
        <RichCaption
          html={itemAttributionHtml}
          as="div"
          className="met-figure-grid-item__attribution"
        />
      )}
    </figcaption>
  );

  return (
    <li
      className={`met-figure-grid__item${hasCaptionContent ? " met-figure-grid__item--has-caption" : ""}`}
      style={
        justifiedBox
          ? { width: justifiedBox.width }
          : rowBox
            ? { width: rowBox.width }
            : undefined
      }
      ref={mergedLiRef}
    >
      {/* A bare <figcaption> directly under <li> (no enclosing <figure>)
          isn't valid HTML - <figcaption>'s only conforming parent is a
          <figure>. display:contents makes this wrapper a pure semantic
          fix with zero visual/layout footprint - see FigureGrid.css's
          own comment on this class for why every existing sizing rule
          on .met-figure-grid__item still applies unaffected. */}
      <div className="met-figure-grid-item-container">
        <figure className={itemClassName}>
          {isItemCaptionTop && captionBlock}
          {useLink ? (
            <a className="met-figure-grid-item__link" href={itemHref}>
              {media}
            </a>
          ) : (
            media
          )}
          {!isItemCaptionTop && captionBlock}
        </figure>
      </div>
    </li>
  );
}

/** Above this many images the pager shows "3 / 14" instead of dots. */
const MAX_PAGER_DOTS = 12;

/**
 * The scrolling gallery's position: one dot per image (the current one
 * marked with aria-current), each a 24px target that scrolls to its image
 * - or, for a long gallery, a compact "3 / 14" counter.
 */
function GalleryPager({
  count,
  active,
  onSelect,
}: {
  count: number;
  active: number;
  onSelect: (index: number) => void;
}) {
  if (count > MAX_PAGER_DOTS) {
    return (
      <p className="met-figure-grid__pager met-figure-grid__pager--count">
        {active + 1} / {count}
      </p>
    );
  }
  return (
    <nav className="met-figure-grid__pager" aria-label="Gallery position">
      {Array.from({ length: count }, (_, i) => (
        <button
          // biome-ignore lint/suspicious/noArrayIndexKey: one dot per position
          key={i}
          type="button"
          className="met-figure-grid__dot"
          aria-label={`Show image ${i + 1} of ${count}`}
          aria-current={i === active ? "true" : undefined}
          onClick={() => onSelect(i)}
        />
      ))}
    </nav>
  );
}

/**
 * A grid or row of images sharing one gallery lightbox (prev/next
 * navigation, counter) - the React component behind `<met-figure-grid>`.
 * Accepts either a flat `images` JSON array or real nested `<met-figure>`
 * light-DOM children. See `figureGridContract`
 * (`src/contracts/figure-grid.contract.ts`) for the machine-readable
 * version of this same public API.
 */
export function FigureGrid({
  images,
  figureDefaults,
  title,
  caption,
  captionAlign,
  captionStyle = "default",
  captionTextWrap = "pretty",
  captionJustify = "responsive",
  captionPosition,
  captionDivider,
  captionMinWidth,
  width,
  columns,
  minItemWidth,
  gap,
  layout = "grid",
  responsive = "scroll",
  scrollBelow = "sm",
  targetRowHeight,
  modifiers,
  variant,
  radius,
  shadow,
  accentColor,
  background,
  borderWidth,
  borderColor,
  borderOpacity,
  hoverEffect,
  hoverIntensity,
  hoverDuration,
  loadAnimation = "none",
  clickAction,
  zoomPan,
  lightbox,
  zoomable,
  maxZoom,
  container,
  runtimeDefaults,
}: FigureGridProps & {
  // See Figure.tsx's identical parameter for what this is (the
  // custom-element adapter's injected ShadowRoot, deliberately excluded
  // from the public FigureGridProps type).
  container?: ShadowRoot;
  // The site's runtime-config value for `lightbox`, which the adapter
  // cannot substitute itself (context-dependent: a linked legacy item
  // keeps its link) - see Figure.tsx's identical parameter.
  runtimeDefaults?: { lightbox?: boolean };
}) {
  // Validates the legacy images JSON entry-by-entry (figureSpec.schema.ts) -
  // a malformed entry is dropped with a console diagnostic, not a
  // gallery-wide failure. Always an array (never undefined), which is
  // what lets every use below drop the `images?`/`images ?? []` guards
  // the raw prop itself would otherwise need everywhere it's read.
  // Memoized on the array's identity: lightbox, layout and hover state
  // re-render the grid constantly, and the gallery is unchanged then. The
  // custom-element adapter hands over a new array for every attribute or
  // property assignment (including re-assigning the same, mutated array).
  const validImages = useMemo(() => parseFigureSpecs(images), [images]);
  // Validated/narrowed to only recognized, inheritable Figure keys -
  // see figureDefaults.schema.ts. Meaningful only for the slotted-
  // composition path below (useFigureChildren applies it to real child
  // custom elements); the legacy images-array path has no such concept
  // since those entries are plain data, not real Figure instances.
  //
  // Memoized (keyed on the raw `figureDefaults` prop, not recomputed
  // fresh every render) specifically so its object identity stays
  // stable across a re-render that has nothing to do with figureDefaults
  // itself changing - useFigureChildren.ts's own effect reacting to this
  // value depends on that: without memoizing here, a fresh object every
  // render (parseFigureDefaults always returns a new one) would make
  // that effect's dependency look different on every render, including
  // the very re-renders IT ITSELF causes via setChildren - an infinite
  // update loop, not just wasted work (caught by a real failing test
  // before this memoization was added).
  const validFigureDefaults = useMemo(
    () => parseFigureDefaults(figureDefaults),
    [figureDefaults],
  );

  // On by default, like a standalone figure: a gallery is for looking
  // closely (zoom-pan), and published grids set it everywhere anyway.
  const isZoomable = zoomable ?? zoomPan ?? true;
  // figureDefaults can raise every legacy item's entrance animation
  // collection-wide (e.g. figureDefaults={{ loadAnimation: "fade-up" }},
  // matching Figure's own "fade-up" baseline) without changing this
  // prop's own grid-level default ("none") - see figure.contract.ts's own
  // comment on why FigureGrid hasn't adopted that baseline directly yet.
  const effectiveLoadAnimation =
    validFigureDefaults.loadAnimation ?? loadAnimation;
  const applied = parseModifiers(modifiers, KNOWN_MODIFIERS, "met-figure-grid");
  // FigureGrid only has variant/captionPosition equivalents to Figure's
  // discoverable props - no fit/position/captionOverlay concept here.
  // variant="modern" is handled separately, below (isModernVariant) -
  // unlike outline/card/frame, it never becomes a met-figure-grid--modern
  // class wrapping the WHOLE collection in one big card; it applies per
  // item instead: each legacy images[] entry's own GridItem card directly
  // (isModern prop, below), and for slotted <met-figure> children, as an
  // implicit figureDefaults.variant default (effectiveFigureDefaults,
  // below) - so the grid's own variant="modern" already works
  // consistently for both authoring forms with no figure-defaults needed.
  // Passing "modern" to addKnownModifier here would just add it to
  // KNOWN_MODIFIERS's warn-on-unknown set for nothing, the same reason
  // "quiet" (Figure-only) is never added there either - see
  // addKnownModifier's own header comment.
  const isModernVariant = variant === "modern";
  if (variant && !isModernVariant) {
    addKnownModifier(
      applied,
      variant,
      KNOWN_MODIFIERS,
      "met-figure-grid",
      "variant",
    );
  }
  // The slotted-composition path's own figureDefaults (useFigureChildren,
  // below): identical to validFigureDefaults, except a grid-level "gap
  // fill" for variant (when isModernVariant) plus the 5 modern-appearance
  // props (shadow/radius/borderWidth/borderColor/borderOpacity, also only
  // when isModernVariant) and captionDivider (variant-independent) - each
  // only ever fills a genuine GAP in figureDefaults, never overrides an
  // explicit figureDefaults.<key> the author already set, matching the
  // precedence design.md already specifies for every figureDefaults key:
  // Figure built-in < runtime Figure default < this < the child's own
  // explicit value.
  //
  // The 5 appearance props are deliberately gated on isModernVariant -
  // without that gate, a non-modern grid (card/frame/outline/unset) would
  // start silently propagating shadow/radius/border-* to slotted children
  // just because this mechanism exists, which is new, unrequested
  // behavior for every existing non-modern FigureGrid. captionDivider is
  // NOT gated on isModernVariant - it's a general, variant-independent
  // concept, so an explicit grid-level value flows to children regardless
  // of the grid's own variant.
  //
  // captionDivider is gated on `!== undefined`, NOT `!== "auto"` - those
  // are different things. `captionDivider` is destructured WITHOUT a
  // default above specifically so this distinction survives: the custom-
  // element adapter never injects a contract's builtin `default` as a
  // prop value (only a real attribute or a genuine runtime-config
  // override reaches here), so `captionDivider === undefined` means
  // "author/runtime genuinely never set this," while an explicit
  // `caption-divider="auto"` (written out loud, or supplied by a
  // site-wide runtime default) is a real, present value indistinguishable
  // from `"none"`/`"line"` at this layer - and must participate in the
  // same gap-fill precedence they do, so it can still override a LOWER
  // Figure builtin/runtime default of e.g. "line". Only a genuinely
  // absent `captionDivider` here injects nothing at all.
  //
  // Deliberately NOT folded into validFigureDefaults itself - the legacy
  // images[] path (GridItem's own figureDefaults prop, effectiveLoadAnimation,
  // the lightbox-caption fallbacks below) has no notion of a per-item
  // `variant`/appearance-preset override at all (see isModern/isCaptionDivider,
  // applied directly to each item below instead), so there's nothing for
  // it to affect there either way; kept separate anyway so a future
  // legacy-path figureDefaults use doesn't silently inherit this
  // grid-level-only behavior by accident.
  const effectiveFigureDefaults = useMemo(() => {
    const gridLevelDefaults = {
      ...(isModernVariant && { variant: "modern" as const }),
      ...(isModernVariant && shadow !== undefined && { shadow }),
      ...(isModernVariant && radius !== undefined && { radius }),
      ...(isModernVariant && borderWidth !== undefined && { borderWidth }),
      ...(isModernVariant && borderColor !== undefined && { borderColor }),
      ...(isModernVariant && borderOpacity !== undefined && { borderOpacity }),
      ...(captionDivider !== undefined && { captionDivider }),
    };
    const gaps = Object.fromEntries(
      Object.entries(gridLevelDefaults).filter(
        ([key]) =>
          validFigureDefaults[key as keyof InheritableFigureDefaults] ===
          undefined,
      ),
    );
    return Object.keys(gaps).length === 0
      ? validFigureDefaults
      : { ...validFigureDefaults, ...gaps };
  }, [
    validFigureDefaults,
    isModernVariant,
    shadow,
    radius,
    borderWidth,
    borderColor,
    borderOpacity,
    captionDivider,
  ]);
  // Grid-level resolution for the legacy images[] path's own per-item
  // GridItem, mirroring Figure.tsx's identical showCaptionDivider formula
  // (minus the overlay/quiet checks, which GridItem applies itself per
  // item against its own resolved captionOverlay - a legacy entry's
  // overlay state is per-image, not grid-wide, unlike quiet, which isn't
  // even a FigureGrid-level concept). Resolved against the SAME "auto"
  // builtin fallback a standalone Figure applies (captionDivider is
  // destructured without a default above, specifically so an explicit
  // "auto" survives the inheritance gap-fill above unchanged from a
  // genuinely absent value - see that block's own comment) - "auto" only
  // shows it for variant="modern"; "line" shows it regardless of variant;
  // "none" always suppresses it.
  const resolvedCaptionDivider = captionDivider ?? "auto";
  const isCaptionDivider =
    resolvedCaptionDivider !== "none" &&
    (resolvedCaptionDivider === "line" || isModernVariant);
  if (captionPosition === "top") applied.add("caption-top");
  const activeHoverEffects = parseModifiers(
    hoverEffect,
    KNOWN_HOVER_EFFECTS,
    "met-figure-grid (hover-effect)",
  );
  // A grid is a shared gallery unless told otherwise - the same default
  // a standalone figure has. An explicit `lightbox`/`click-action` on the
  // grid wins; without one, a legacy item with its own `href` keeps its
  // link (below), exactly as a linked standalone figure does.
  const gridLightbox =
    lightbox ??
    (clickAction === undefined ? undefined : clickAction === "lightbox") ??
    runtimeDefaults?.lightbox;
  const isLightbox = gridLightbox ?? true;
  const isCaptionTop = applied.has("caption-top");

  const {
    index: galleryIndex,
    isOpen,
    isClosing,
    open,
    close,
    goTo,
  } = useLightboxState(
    (i) => dispatchHostEvent(container, "met-figure-grid-open", { index: i }),
    (i) => dispatchHostEvent(container, "met-figure-grid-close", { index: i }),
    (i) =>
      dispatchHostEvent(container, "met-figure-grid-navigate", { index: i }),
  );
  // A button in the legacy GridItem path, or a slotted <met-figure>
  // itself once shared-gallery interception opens it (below) - either
  // way, the element to refocus once the gallery closes.
  const lastTriggerRef = useRef<HTMLElement | null>(null);

  // design.md §31's slotted-composition grammar: a FigureGrid with
  // nested <met-figure>/<wiki-figure> children in its light DOM renders
  // and tracks those directly (see useFigureChildren's own comment)
  // instead of the legacy `images`-array path below. The two are
  // mutually exclusive per instance, not merged - a grid either has real
  // Figure children or a legacy `images` array, never both at once.
  const figureChildren = useFigureChildren(container, effectiveFigureDefaults);
  const hasSlottedChildren = figureChildren.length > 0;

  // Each legacy item's own resolved lightbox participation - the same
  // resolveLightboxIntent formula Figure.tsx uses for itself, with this
  // grid's own resolved `isLightbox` (below) as the fallback tier once an
  // item doesn't set its own `lightbox` and figureDefaults doesn't either
  // (figureDefaults sits between the grid-level value and the item's own
  // explicit override - see FigureGridProps.figureDefaults's own comment).
  const legacyItemLightbox = validImages.map((img) =>
    resolveLightboxIntent({
      lightbox: img.lightbox,
      fallback: validFigureDefaults.lightbox ?? gridLightbox ?? !img.href,
    }),
  );
  // A slotted child's own lightbox intent is already fully resolved
  // (including figureDefaults, injected into the child before it resolves
  // itself - see useFigureChildren.ts) by the time it reports a
  // descriptor; `undefined` (not yet reported) is treated as "not yet
  // participating" rather than assumed true, since a child with no
  // descriptor yet hasn't rendered any real trigger to click either -
  // self-correcting once it upgrades and this component re-renders.
  const participants = hasSlottedChildren
    ? figureChildren.map((c) => c.descriptor?.lightbox === true)
    : legacyItemLightbox;

  // Only lightbox-enabled items participate in the shared gallery's
  // index/navigation (design.md's "mixed lightbox-enabled/disabled
  // children must work") - `galleryIndexForFullIndex[i]` is item i's own
  // position within that filtered subset (`undefined` if it doesn't
  // participate at all), used both for GridItem's aria-label numbering
  // and to translate a click/request-open's full-array index into the
  // gallery's own index space below. Built in the same single pass as
  // `count`, from the exact same `participants` array `lightboxImages`
  // below also filters by, so the two can never disagree.
  const galleryIndexForFullIndex: (number | undefined)[] = [];
  let count = 0;
  for (const p of participants) {
    galleryIndexForFullIndex.push(p ? count : undefined);
    if (p) count++;
  }

  // If the participating set shrinks while the gallery is open (a
  // slotted child removed from the DOM, or its own resolved lightbox
  // value flipping to false, both while its Lightbox entry was the one
  // currently showing), `galleryIndex` can end up pointing past the end
  // of the now-shorter `lightboxImages` - Lightbox itself renders null
  // for an out-of-range index but `isOpen` stays true, leaving
  // useScrollLock's page-scroll lock stuck with no visible dialog/close
  // control. Closing outright here, rather than remapping/clamping to a
  // nearby index, avoids ever silently swapping in a DIFFERENT image
  // than the one the reader was actually looking at.
  useEffect(() => {
    if (isOpen && galleryIndex !== null && galleryIndex >= count) {
      close();
    }
  }, [isOpen, galleryIndex, count, close]);

  // layout="justified"/layout="row" (design.md's justified-gallery grid
  // API cleanup, and this component's own row-layout fix) - each item's
  // aspect ratio, needed by both algorithms, works identically across
  // both render paths above: a slotted child's ratio comes from its own
  // already-reported FigureDescriptor (updated live once its image loads
  // and reports met-figure-metrics - see useFigureChildren.ts), a legacy
  // entry's from figureSpecRatio(). Both hooks below are called
  // unconditionally (rules of hooks) regardless of `layout` - harmless
  // when unused, and keeps this component's hook order stable across a
  // `layout` prop change.
  // Legacy `images[]` entries have no descriptor/event mechanism of their
  // own to report a loaded image's real natural size the way a slotted
  // `<met-figure>` child does - without this, an entry given none of
  // `ratio`/`intrinsicWidth`+`intrinsicHeight`/`width`+`height` (a plain
  // `{ src }`, the common minimal case) permanently reports `NaN` to
  // `itemRatios` below, even long after its own `<img>` has actually
  // loaded and its true natural size is sitting right there - see
  // GridItem's own `onNaturalRatio` (mirrors Figure.tsx's identical
  // `loadedAspectRatio` fallback for the exact same gap). Keyed by index,
  // matching every other per-item array this component already keeps in
  // `validImages` order.
  const [legacyLoadedRatios, setLegacyLoadedRatios] = useState<
    Record<number, number>
  >({});
  const handleLegacyNaturalRatio = useCallback(
    (index: number, ratio: number) => {
      setLegacyLoadedRatios((prev) =>
        prev[index] === ratio ? prev : { ...prev, [index]: ratio },
      );
    },
    [],
  );
  const gapCss = resolveSpacing(gap, GAP_PRESETS);
  const [gapPx, setGapPx] = useState(() => DEFAULT_GAP_REM * rootFontPx());
  const itemRatios = hasSlottedChildren
    ? figureChildren.map((c) => c.descriptor?.ratio ?? Number.NaN)
    : validImages.map((img, i) => {
        const staticRatio = figureSpecRatio(img);
        return Number.isFinite(staticRatio)
          ? staticRatio
          : (legacyLoadedRatios[i] ?? Number.NaN);
      });
  const { containerRef: justifiedContainerRef, rows: justifiedRows } =
    useJustifiedLayout(
      itemRatios,
      targetRowHeight ?? DEFAULT_JUSTIFIED_ROW_HEIGHT,
      gapPx,
    );
  // Flat, original-item-order list of computed boxes (justifiedRows
  // groups them by row for CSS purposes only - see justifiedLayout.ts's
  // own "preserves item order" guarantee) - [] before the container's
  // width is first measured (useJustifiedLayout's own comment), which
  // the render below falls back to naturally (no per-item inline
  // width/height until this is populated).
  const justifiedBoxes = justifiedRows.flat();
  // layout="row"'s own balanced-row algorithm - see
  // shared/useRowBalanceLayout.ts's own header comment for the full
  // algorithm. `rowBoxes` is `[]` (falls back to CSS, see
  // FigureGrid.css) before the container is first measured, or while
  // `isRowStacked` is true.
  const {
    containerRef: rowContainerRef,
    itemRef: rowItemRef,
    boxes: rowBoxes,
    isStacked: isRowStacked,
  } = useRowBalanceLayout(itemRatios, gapPx);

  // The interceptable half of design.md §31's request/cancel pattern
  // (see shared/figureEvents.ts, Figure.tsx's own `handleOpen`): every
  // slotted Figure child fires met-figure-request-open before opening
  // its own individual lightbox. A grid that itself wants a shared
  // gallery (isLightbox) claims that request instead, opening its own
  // lightbox at that child's index - a grid that doesn't (the default)
  // leaves it alone, so each child Figure keeps behaving exactly like a
  // fully standalone one, unaffected by being nested here at all.
  // biome-ignore lint/correctness/useExhaustiveDependencies: galleryIndexForFullIndex is a fresh array every render, but for the slotted path it reads inside this closure is fully determined by figureChildren (already a dependency) - whenever figureChildren changes, this effect already re-runs and captures a freshly-correct one in the same pass.
  useEffect(() => {
    if (!isLightbox) return;
    const hostEl = (container as ShadowRoot | undefined)?.host;
    if (!(hostEl instanceof HTMLElement)) return;

    function onRequestOpen(e: Event) {
      const target = e.target;
      if (!(target instanceof HTMLElement)) return;
      const idx = figureChildren.findIndex((c) => c.element === target);
      if (idx === -1) return;
      const galleryIdx = galleryIndexForFullIndex[idx];
      // A non-participating child (its own lightbox resolved to false)
      // never gets here in practice - Figure.tsx's own handleOpen only
      // dispatches request-open at all when its own isLightbox is true,
      // which is exactly what participants[idx] already reflects. Guarded
      // defensively rather than assumed.
      if (galleryIdx === undefined) return;
      e.preventDefault();
      lastTriggerRef.current = target;
      open(galleryIdx);
    }

    hostEl.addEventListener(FIGURE_REQUEST_OPEN_EVENT, onRequestOpen);
    return () => {
      hostEl.removeEventListener(FIGURE_REQUEST_OPEN_EVENT, onRequestOpen);
    };
  }, [container, isLightbox, figureChildren, open]);

  // `columns` arrives as a number, a numeric string (an attribute) or
  // the literal "auto" (contract kind `numberOrAuto`).
  const isColumnsAuto = columns === "auto";
  const numericColumns = isColumnsAuto ? undefined : Number(columns);

  const isJustified = layout === "justified";
  const isRow = layout === "row";

  // A phone-width grid becomes a swipeable gallery rather than a column of
  // shrunken (or stacked) panels: the grid's own width is measured, so a
  // grid in a narrow column of a wide page adapts too.
  const gridWidth = useElementWidth(
    (container as ShadowRoot | undefined)?.host ?? null,
  );
  const remPx = rootFontPx();
  const itemCount = hasSlottedChildren
    ? figureChildren.length
    : validImages.length;
  const isScrolling =
    responsive !== "stack" &&
    layout !== "justified" &&
    itemCount > 1 &&
    gridWidth > 0 &&
    gridWidth < (SCROLL_BREAKPOINTS_REM[scrollBelow] ?? 30) * remPx;

  // The scrolling gallery's position: which panel is in view, kept from
  // the scroll position (once per frame), and a pager to jump to any one.
  const isPaged = (isScrolling || layout === "strip") && itemCount > 1;
  const [itemsEl, setItemsEl] = useState<HTMLUListElement | null>(null);
  const itemsRef = useCallback(
    (node: HTMLUListElement | null) => {
      setItemsEl(node);
      if (isJustified) justifiedContainerRef(node);
      else if (isRow) rowContainerRef(node);
    },
    [isJustified, isRow, justifiedContainerRef, rowContainerRef],
  );
  // Read the gap the browser actually renders (presets are rem, authors
  // may use %, em or clamp()) so the JS row packing matches it exactly.
  // Re-read when the gap or the grid's width (a % or cqi gap) changes.
  // biome-ignore lint/correctness/useExhaustiveDependencies: gapCss and gridWidth are re-measure triggers.
  useLayoutEffect(() => {
    if (!itemsEl || (!isJustified && !isRow)) return;
    const measured = resolveGapPx(itemsEl);
    if (Number.isFinite(measured)) {
      setGapPx((current) => (current === measured ? current : measured));
    }
  }, [itemsEl, isJustified, isRow, gapCss, gridWidth]);
  const [activeSlide, setActiveSlide] = useState(0);
  const scrollFrame = useRef(0);
  const onItemsScroll = useCallback(() => {
    if (scrollFrame.current || !itemsEl) return;
    scrollFrame.current = requestAnimationFrame(() => {
      scrollFrame.current = 0;
      const start = itemsEl.getBoundingClientRect().left;
      let best = 0;
      let bestDistance = Number.POSITIVE_INFINITY;
      Array.from(itemsEl.children).forEach((item, i) => {
        const distance = Math.abs(item.getBoundingClientRect().left - start);
        if (distance < bestDistance) {
          bestDistance = distance;
          best = i;
        }
      });
      setActiveSlide(best);
    });
  }, [itemsEl]);
  useEffect(() => () => cancelAnimationFrame(scrollFrame.current), []);
  const showSlide = useCallback(
    (i: number) => {
      const item = itemsEl?.children[i] as HTMLElement | undefined;
      if (!itemsEl || !item) return;
      itemsEl.scrollTo({
        left:
          item.getBoundingClientRect().left -
          itemsEl.getBoundingClientRect().left +
          itemsEl.scrollLeft,
      });
    },
    [itemsEl],
  );

  const className = [
    "met-figure-grid",
    ...Array.from(applied).map((m) => `met-figure-grid--${m}`),
    ...Array.from(activeHoverEffects).map((m) => `met-figure-grid--hover-${m}`),
    ...(isLightbox ? ["met-figure-grid--lightbox"] : []),
    ...(layout === "row" ? ["met-figure-grid--layout-row"] : []),
    // A deliberate, JS-measured fallback (useRowBalanceLayout.ts's own
    // `isStacked`) to a one-column stack at a genuinely narrow container
    // width - not the accidental `flex-wrap` this component used to
    // inherit from the base items container.
    ...(layout === "row" && isRowStacked && !isScrolling
      ? ["met-figure-grid--row-stacked"]
      : []),
    ...(isScrolling ? ["met-figure-grid--scrolling"] : []),
    ...(layout === "justified" ? ["met-figure-grid--layout-justified"] : []),
    ...(layout === "masonry" ? ["met-figure-grid--layout-masonry"] : []),
    ...(layout === "strip" ? ["met-figure-grid--layout-strip"] : []),
    ...(isColumnsAuto ? ["met-figure-grid--columns-auto"] : []),
    ...(title || caption ? ["met-figure-grid--has-caption"] : []),
  ].join(" ");

  // Shared styling tokens - see shared/frameStyleVars.ts (also used by
  // Figure). columns/minItemWidth are FigureGrid-only, applied
  // separately.
  const gridStyle = buildFrameStyleVars({
    width,
    captionMinWidth,
    radius,
    shadow,
    accentColor,
    background,
    borderWidth,
    borderColor,
    borderOpacity,
    hoverIntensity,
    hoverDuration,
  });
  const setGridVar = makeVarSetter(gridStyle);
  if (isPositive(numericColumns)) {
    setGridVar("--met-grid-columns", String(Math.floor(numericColumns)));
  }
  if (isPositive(minItemWidth)) {
    setGridVar("--met-grid-min-item-width", `${minItemWidth}px`);
  }
  if (gapCss !== null) setGridVar("--met-figure-gap", gapCss);

  const captionHtml = useCaptionHtml(title, caption, captionStyle);

  // Only lightbox-participating entries, in order - the same array
  // lightboxImages below is built from, so `current` (whichever one is
  // open, addressed by the gallery's own filtered index space) and that
  // array's contents can never disagree.
  const participatingLegacyImages = validImages.filter(
    (_, i) => participants[i],
  );

  // Same lightboxCaption fallback chain as Figure (resolveLightboxIntent's
  // sibling for caption visibility - hideLightboxCaption/
  // showLightboxCaption's own explicit-wins-then-figureDefaults-then-
  // hidden-by-default tri-state, not just a flat hideLightboxCaption
  // check), computed once for whichever image is currently open rather
  // than per-image - useCaptionHtml is a hook, so it can't be called
  // inside images.map(). Legacy `images`-path only - a slotted child
  // already resolves and reports its own lightboxCaptionHtml on its
  // descriptor (see lightboxImages below), with no fallback chain to
  // re-derive here.
  const current =
    !hasSlottedChildren && galleryIndex !== null
      ? participatingLegacyImages[galleryIndex]
      : null;
  const currentHideLightboxCaption =
    current?.hideLightboxCaption ?? validFigureDefaults.hideLightboxCaption;
  const currentShowLightboxCaption =
    current?.showLightboxCaption ?? validFigureDefaults.showLightboxCaption;
  const currentLightboxDisabled =
    current?.lightboxCaption === "false" ||
    currentHideLightboxCaption === true ||
    !(
      currentHideLightboxCaption === false ||
      currentShowLightboxCaption === true
    );
  // No `?? current?.alt` tail, unlike an earlier version of this formula -
  // Figure's own lightboxCaptionHtml never falls back to alt text either
  // (Figure.tsx's lightboxCaptionHtml), so this stays exactly in sync.
  const currentLightboxBody = currentLightboxDisabled
    ? ""
    : (current?.lightboxCaption ?? current?.caption ?? "");
  const currentLightboxTitle = currentLightboxDisabled
    ? ""
    : (current?.title ?? "");
  const currentLightboxCaptionStyle =
    current?.captionStyle ?? validFigureDefaults.captionStyle ?? "default";
  const currentLightboxCaptionHtml = useCaptionHtml(
    currentLightboxTitle,
    currentLightboxBody,
    currentLightboxCaptionStyle,

    { mirror: true },
  );

  if (!hasSlottedChildren && validImages.length === 0) {
    return (
      <div className="met-figure-grid__error" role="alert">
        No images provided to &lt;met-figure-grid&gt;.
      </div>
    );
  }

  // A real <figcaption>, not a <div> - this is the whole collection's own
  // caption (design.md's Phase 4 "make collection-level semantics
  // intentional"), describing the full set of images the way a multi-
  // panel scientific figure's single caption describes every panel.
  // Placed as either the first or last child of the outer <figure> below
  // (isCaptionTop swaps which), satisfying <figcaption>'s own "must be
  // the figure's first or last child" requirement.
  const captionBlock = captionHtml && (
    <RichCaption
      html={captionHtml}
      as="figcaption"
      part="caption"
      className={captionClassName("met-figure-grid__caption", {
        extra: "met-fill-width",
        align: captionAlign,
        style: captionStyle,
        wrap: captionTextWrap,
        justify: captionJustify,
      })}
    />
  );

  // Slotted mode: every child already resolved and sanitized its own
  // lightboxCaptionHtml (see figureDescriptor.ts) before ever reporting
  // its descriptor, so every entry can carry its real captionHtml right
  // away - unlike the legacy path below, there's no per-render hook call
  // needed to compute it lazily for just the current entry. Filtered to
  // only lightbox-participating children (`participants`) - the same
  // filter `count`/`galleryIndexForFullIndex` above are already built
  // from, so this array's own length/order always matches `count` and
  // `galleryIndex` exactly.
  //
  // Legacy path: only the currently open entry carries real captionHtml -
  // Lightbox only ever reads the entry at the current index, and
  // navigating recomputes current/currentLightboxCaptionHtml for the new
  // one. Each entry's own zoomable/maxZoom is resolved with the same
  // figureDefaults-then-grid-level precedence as its lightbox
  // participation above - see Lightbox.tsx's own per-image
  // zoomable/maxZoom handling.
  const lightboxImages = hasSlottedChildren
    ? figureChildren
        .filter((_, i) => participants[i])
        .map((child) => ({
          src: child.descriptor?.src ?? "",
          fullSrc: child.descriptor?.fullSrc,
          alt: child.descriptor?.alt ?? "",
          badge: child.descriptor?.badge,
          captionHtml: child.descriptor?.lightboxCaptionHtml,
          captionAlign: child.descriptor?.captionAlign,
          captionTextWrap: child.descriptor?.captionTextWrap,
          captionJustify: child.descriptor?.captionJustify,
          zoomable: child.descriptor?.zoomable,
          maxZoom: child.descriptor?.maxZoom,
        }))
    : participatingLegacyImages.map((img, i) => ({
        src: img.src,
        fullSrc: img.fullSrc,
        alt: resolveFigureAlt(img),
        badge: img.badge,
        captionHtml:
          i === galleryIndex ? currentLightboxCaptionHtml : undefined,
        captionAlign: img.captionAlign ?? validFigureDefaults.captionAlign,
        captionJustify:
          img.captionJustify ?? validFigureDefaults.captionJustify,
        zoomable: img.zoomable ?? validFigureDefaults.zoomable ?? isZoomable,
        maxZoom:
          img.maxZoom ??
          validFigureDefaults.maxZoom ??
          maxZoom ??
          DEFAULT_MAX_ZOOM,
      }));

  // Per-src occurrence counter for GridItem's own React key below - see
  // that map's own comment.
  const srcOccurrence = new Map<string, number>();

  return (
    // display:contents - see Figure.tsx: the lightbox below is a sibling
    // of .met-figure-grid, not a descendant, so it needs these custom
    // properties applied at this level too.
    <div style={gridStyle}>
      {/* A real <figure>, not a bare <div> - the whole collection is
          conceptually a (possibly multi-panel) figure in its own right,
          with captionBlock above/below as its own real <figcaption> when
          a collection title/caption is given. Nested child Figures (both
          the legacy images[]-adapter GridItem's own per-item <figure>,
          and a real slotted <met-figure> custom element's independent
          Shadow-DOM-isolated <figure>) keep their own separate semantics
          regardless - nested <figure> elements are valid HTML. */}
      <figure className={className}>
        {isCaptionTop && captionBlock}
        <ul
          className="met-figure-grid__items"
          part="items"
          // A scrolling strip must be reachable and named for keyboard
          // and screen-reader users (scrollable-region rule).
          tabIndex={layout === "strip" || isScrolling ? 0 : undefined}
          aria-label={
            layout === "strip" || isScrolling
              ? toPlainText(title ?? "") || "Image gallery"
              : undefined
          }
          ref={itemsRef}
          onScroll={isPaged ? onItemsScroll : undefined}
        >
          {hasSlottedChildren
            ? figureChildren.map((child, i) => {
                // Only `width` is set explicitly for a slotted child
                // (not `height` too, unlike the legacy GridItem case
                // below) - its own aspect-ratio-driven CSS already
                // determines a matching height on its own, since that's
                // exactly the ratio this box was computed from in the
                // first place; forcing both independently risks the two
                // disagreeing by a rounding hair. layout="row"'s own
                // balanced-row box works exactly the same way - see
                // useRowBalanceLayout.ts's own header comment for why
                // measuring THIS <li> (rather than reaching into the
                // slotted child's own separate Shadow DOM) is what lets
                // row balancing work for slotted composition too.
                const box = isJustified
                  ? justifiedBoxes[i]
                  : isRow && !isScrolling
                    ? rowBoxes[i]
                    : undefined;
                return (
                  <li
                    key={child.slotName}
                    className="met-figure-grid__item met-figure-grid__item--slotted"
                    style={box ? { width: box.width } : undefined}
                    ref={isRow ? rowItemRef(i) : undefined}
                  >
                    <slot name={child.slotName} />
                  </li>
                );
              })
            : validImages.map((img, i) => {
                // A running per-src occurrence counter, not a plain array
                // index - two entries sharing the same `src` (a real,
                // supported case) get distinct keys (`src::0`, `src::1`,
                // ...) so React never sees a duplicate key, while every
                // non-duplicate entry (the overwhelming common case) still
                // keys as plainly as `key={img.src}` did before, keeping
                // React's existing reorder-preserves-state behavior
                // unchanged for that case.
                const occurrence = srcOccurrence.get(img.src) ?? 0;
                srcOccurrence.set(img.src, occurrence + 1);
                return (
                  <GridItem
                    key={`${img.src}::${occurrence}`}
                    animationKey={`${img.src}::${occurrence}`}
                    img={img}
                    index={i}
                    displayIndex={galleryIndexForFullIndex[i]}
                    isLightbox={legacyItemLightbox[i] ?? false}
                    isModern={isModernVariant}
                    isCaptionDivider={isCaptionDivider}
                    loadAnimation={effectiveLoadAnimation}
                    justifiedBox={isJustified ? justifiedBoxes[i] : undefined}
                    rowBox={isRow && !isScrolling ? rowBoxes[i] : undefined}
                    rowItemRef={isRow ? rowItemRef(i) : undefined}
                    figureDefaults={validFigureDefaults}
                    onOpen={(idx, trigger) => {
                      const galleryIdx = galleryIndexForFullIndex[idx];
                      if (galleryIdx === undefined) return;
                      lastTriggerRef.current = trigger;
                      open(galleryIdx);
                    }}
                    // Only relevant when this item's own static ratio is
                    // actually consumed for layout (row/justified - see
                    // itemRatios above) - skipped for the default grid
                    // layout so a loading image there never triggers a
                    // needless extra re-render for a value nothing reads.
                    onNaturalRatio={
                      isRow || isJustified
                        ? handleLegacyNaturalRatio
                        : undefined
                    }
                  />
                );
              })}
        </ul>
        {isPaged && (
          <GalleryPager
            count={itemCount}
            active={activeSlide}
            onSelect={showSlide}
          />
        )}
        {!isCaptionTop && captionBlock}
      </figure>

      <Lightbox
        classPrefix="met-figure-grid"
        images={lightboxImages}
        index={galleryIndex ?? 0}
        isOpen={isOpen}
        isClosing={isClosing}
        onClose={close}
        onNavigate={(i) => goTo(i, count)}
        restoreFocusRef={lastTriggerRef}
        zoomable={isZoomable}
        maxZoom={maxZoom}
      />
    </div>
  );
}
