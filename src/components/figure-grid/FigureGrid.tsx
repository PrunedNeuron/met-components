import type { CSSProperties } from "react";
import { useRef } from "react";
import { useFigureGridDefaults } from "../../shared/componentDefaults";
import { isPositive, makeVarSetter } from "../../shared/cssVars";
import type { FrameProps } from "../../shared/frameProps";
import { buildFrameStyleVars } from "../../shared/frameStyleVars";
import { dispatchHostEvent } from "../../shared/hostEvents";
import { Lightbox } from "../../shared/Lightbox";
import { addKnownModifier, parseModifiers } from "../../shared/modifiers";
import type { CaptionStyle } from "../../shared/RichCaption";
import { RichCaption } from "../../shared/RichCaption";
import { resolveFitModifier } from "../../shared/resolveFit";
import { resolveLightboxCaptionSource } from "../../shared/resolveLightboxCaption";
import { loadRuntimeConfig } from "../../shared/runtimeConfig";
import { useAttributionHtml } from "../../shared/useAttributionHtml";
import { mightContainMath, useCaptionHtml } from "../../shared/useCaptionHtml";
import type { AnimationStyle } from "../../shared/useEntranceAnimation";
import { useEntranceAnimation } from "../../shared/useEntranceAnimation";
import { useImageLoadStatus } from "../../shared/useImageLoadStatus";
import { useLightboxState } from "../../shared/useLightboxState";
import { useMathPreload } from "../../shared/useMathPreload";
import type { FigureProps } from "../figure/Figure";

// Harmless/idempotent if bootstrap.ts or Figure.tsx already called this -
// see shared/runtimeConfig.ts.
loadRuntimeConfig();

// Pure layout/style modifiers for the GRID CONTAINER ITSELF (its own
// whole-grid chrome, independent of any per-item chrome below) - see
// Figure.tsx for the same trigger-based split (modifiers = static,
// hoverEffect = hover, loadAnimation = scroll, clickAction = click).
const KNOWN_MODIFIERS = ["outline", "card", "frame", "caption-top"] as const;
const KNOWN_HOVER_EFFECTS = ["zoom"] as const;

// Per-ITEM modifiers/hover-effects - every image is now a full Figure (see
// GridImage below), so it gets Figure's own full vocabulary here, minus
// the page-flow-only position values (float-left/float-right/side/
// full-bleed/center-text), which have no meaning inside a grid cell that's
// already laid out by the grid/row algorithm - setting `position` on an
// item is a no-op (not forwarded at all, see GridItem below).
const KNOWN_ITEM_MODIFIERS = [
  "natural",
  "fit",
  "outline",
  "overlay",
  "reveal",
  "card",
  "frame",
  "quiet",
  "caption-top",
] as const;
const KNOWN_ITEM_HOVER_EFFECTS = [
  "zoom",
  "lift",
  "glow",
  "brighten",
  "desaturate",
] as const;

// Caps the stagger spread so a grid of 20+ images doesn't make someone
// wait through a long tail of delayed reveals - beyond this many items,
// later ones animate at the same delay as the last staggered one instead
// of getting progressively later.
const MAX_STAGGERED_ITEMS = 8;
const STAGGER_STEP_SECONDS = 0.06;

/**
 * Every prop an individual `<met-figure>` accepts, available per image in
 * a grid - the core idea behind this redesign: a FigureGrid is a set of
 * Figures that happen to share a layout and a set of DEFAULTS (every
 * FrameProps-style prop FigureGrid itself also declares - captionAlign,
 * variant, radius, hoverEffect, etc. - falls back from the grid level to
 * each item, exactly like CSS inheritance: set it once on
 * `<met-figure-grid>` for every image, or override it on one specific
 * image's own entry in `images`). `src` stays the one genuinely required
 * field; everything else, including `title`/`caption`, is as optional
 * here as it is on a standalone Figure.
 *
 * Not every Figure prop has a meaningful grid-item equivalent:
 * `position` (float-left/float-right/side/full-bleed) is page-flow-only
 * and is silently ignored per item (the grid/row layout already places
 * every item); `zoomable`/`maxZoom` control the ONE shared gallery
 * dialog's zoom behavior, not a single slide, so they're read from
 * `<met-figure-grid>` only, never from an individual image.
 */
export type GridImage = FigureProps & {
  /**
   * Per-image height override, in px - applied directly to this image's
   * thumbnail. Has no equivalent on a standalone Figure (which sizes via
   * `width`/`ratio`/`fit` instead), so it's the one field here that isn't
   * also a Figure prop.
   */
  height?: number;
};

export type FigureGridProps = FrameProps & {
  /** The images to display, in order - each one a full Figure, see GridImage. */
  images: GridImage[];
  /** Shared title shown for the whole grid. */
  title?: string;
  /** Shared caption shown for the whole grid. */
  caption?: string;
  /** Max width in px. */
  width?: number;
  /**
   * Number of columns in the default `"grid"` layout. Responsive below
   * that ceiling - actual rendered columns shrink to fit the available
   * width, never exceeding this count.
   * @default 6
   */
  columns?: number;
  /**
   * `"grid"` (default): fixed column count. `"row"`: every image in a
   * row shares one common height, widths follow each image's own aspect ratio.
   * @default "grid"
   */
  layout?: "grid" | "row";
  /** Shared row height in px. Only meaningful when `layout="row"`. */
  rowHeight?: number; // px
  /**
   * Gap between items (and between the grid and its shared caption), in
   * px. Unset falls back to the design-token default
   * (`--met-figure-gap`, 0.65rem) - the same token Figure's own
   * image-to-caption gap uses.
   */
  gap?: number; // px
};

function GridItem({
  img,
  index,
  gridIsLightbox,
  gridLoadAnimation,
  gridCaptionAlign,
  gridCaptionStyleDefault,
  defaultFit,
  onOpen,
}: {
  img: GridImage;
  index: number;
  gridIsLightbox: boolean;
  gridLoadAnimation: AnimationStyle;
  gridCaptionAlign: "left" | "center" | "right";
  gridCaptionStyleDefault: CaptionStyle;
  defaultFit: "cover" | "responsive" | "original";
  onOpen: (index: number, trigger: HTMLButtonElement) => void;
}) {
  const itemLoadAnimation = img.loadAnimation ?? gridLoadAnimation;
  const delay = Math.min(index, MAX_STAGGERED_ITEMS) * STAGGER_STEP_SECONDS;
  const entranceRef = useEntranceAnimation<HTMLLIElement>(
    itemLoadAnimation,
    delay,
  );

  const {
    status: imgStatus,
    setStatus: setImgStatus,
    imgRef,
  } = useImageLoadStatus(img.src);

  // `width`/`height` here are a direct per-image pixel override on the
  // <img> itself (pre-dating this redesign) - deliberately NOT the same
  // concept as Figure's own `width` (a figure's overall max-width), which
  // is why they're handled here rather than via buildFrameStyleVars below.
  const sizeStyle: CSSProperties = {};
  if (img.width && Number.isFinite(img.width) && img.width > 0) {
    sizeStyle.width = `${img.width}px`;
  }
  if (img.height && Number.isFinite(img.height) && img.height > 0) {
    sizeStyle.height = `${img.height}px`;
  }

  // Per-item chrome - falls back to nothing at the grid level (no single
  // "default modifier" a whole grid could sensibly apply per-item; the
  // grid's OWN modifiers/variant continue to style the grid container
  // itself, entirely independently - see FigureGrid() below). `position`
  // is deliberately not read here at all - see GridImage's own TSDoc.
  const itemApplied = parseModifiers(
    img.modifiers,
    KNOWN_ITEM_MODIFIERS,
    "met-figure-grid (per-image modifiers)",
  );
  const rawFit = img.fit as string | undefined;
  resolveFitModifier(rawFit, itemApplied, defaultFit);
  if (img.variant) {
    addKnownModifier(
      itemApplied,
      img.variant,
      KNOWN_ITEM_MODIFIERS,
      "met-figure-grid (per-image)",
      "variant",
    );
  }
  if (img.captionPosition === "top") itemApplied.add("caption-top");
  if (img.captionOverlay === "always" || img.captionOverlay === "hover") {
    itemApplied.add("overlay");
  }
  if (img.captionOverlay === "hover") itemApplied.add("reveal");
  const itemHoverEffects = parseModifiers(
    img.hoverEffect,
    KNOWN_ITEM_HOVER_EFFECTS,
    "met-figure-grid (per-image hover-effect)",
  );
  const itemIsCaptionTop = itemApplied.has("caption-top");

  // Same legacy-prop precedence as Figure.tsx/FigureGrid itself - an
  // explicit per-image `lightbox` always wins; `clickAction`/`zoomPan`
  // are only consulted when it's entirely absent, and only then does the
  // grid-level setting apply. See DEPRECATIONS.md.
  const itemIsLightbox =
    img.lightbox ??
    (img.clickAction === undefined
      ? gridIsLightbox
      : img.clickAction === "lightbox");

  // href and the lightbox are mutually exclusive at the item level too -
  // same rule, same warning, as Figure.tsx.
  const itemHref = !itemIsLightbox ? img.href : undefined;
  if (img.href && itemIsLightbox) {
    console.warn(
      `<met-figure-grid>: image ${index + 1}'s "href" is ignored because it (or the grid) has the lightbox enabled - the two are mutually exclusive interactions.`,
    );
  }

  // Per-item styling tokens - unset props simply aren't written here, so
  // they fall through to whatever the grid container itself set (ordinary
  // CSS custom-property inheritance - see shared/frameStyleVars.ts) rather
  // than needing an explicit JS-level fallback for each one.
  const itemStyle = buildFrameStyleVars(
    {
      radius: img.radius,
      shadow: img.shadow,
      accentColor: img.accentColor,
      background: img.background,
      borderWidth: img.borderWidth,
      borderColor: img.borderColor,
      borderOpacity: img.borderOpacity,
      hoverIntensity: img.hoverIntensity,
      hoverDuration: img.hoverDuration,
    },
    // This <li> must keep generating its own real box (the grid's flex
    // sizing, and captionOverlay's positioning context, both depend on
    // it) - see buildFrameStyleVars' own comment on why the default
    // (`display: contents`, correct for the WRAPPER div below) would
    // silently break both here.
    { includeDisplayContents: false },
  );
  makeVarSetter(itemStyle)("--met-figure-ratio", img.ratio);

  const thumb =
    imgStatus === "error" ? (
      <div className="met-figure-grid__thumb-error" role="alert">
        Image failed to load
      </div>
    ) : (
      <img
        ref={imgRef}
        className={`met-figure-grid__thumb${imgStatus === "loading" ? " met-figure-grid__thumb--loading" : ""}`}
        src={img.src}
        srcSet={img.srcset}
        sizes={img.sizes}
        fetchPriority={img.fetchPriority}
        alt={img.alt ?? ""}
        style={sizeStyle}
        // See Figure.tsx: loading="lazy" is unreliable inside a Shadow DOM.
        decoding="async"
        onLoad={() => setImgStatus("loaded")}
        onError={() => setImgStatus("error")}
      />
    );

  // Independent of the grid-level captionStyle - an image without its own
  // style set gets the configured default, not whatever the shared
  // caption uses.
  const itemCaptionStyle = img.captionStyle ?? gridCaptionStyleDefault;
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
  const itemCaptionAlign = img.captionAlign ?? gridCaptionAlign;

  const itemClassName = [
    "met-figure-grid__item",
    ...Array.from(itemApplied).map((m) => `met-figure-grid__item--${m}`),
    ...Array.from(itemHoverEffects).map(
      (m) => `met-figure-grid__item--hover-${m}`,
    ),
    ...(itemIsLightbox ? ["met-figure-grid__item--lightbox"] : []),
    ...(hasCaptionContent ? ["met-figure-grid__item--has-caption"] : []),
  ].join(" ");

  const media =
    itemIsLightbox && imgStatus !== "error" ? (
      <button
        type="button"
        className="met-figure-grid__thumb-button"
        aria-label={`View larger: ${img.alt || `image ${index + 1}`}`}
        onClick={(e) => onOpen(index, e.currentTarget)}
      >
        {thumb}
      </button>
    ) : itemHref ? (
      <a className="met-figure-grid__thumb-link" href={itemHref}>
        {thumb}
      </a>
    ) : (
      thumb
    );

  const captionBlock = hasCaptionContent && (
    <figcaption
      className={`met-figure-grid__item-caption met-fill-width${itemCaptionAlign ? ` met-figure-grid__item-caption--${itemCaptionAlign}` : ""}${itemCaptionStyle !== "default" ? ` met-figure-grid__item-caption--style-${itemCaptionStyle}` : ""}`}
    >
      {itemCaptionHtml && <RichCaption html={itemCaptionHtml} as="span" />}
      {itemAttributionHtml && (
        <RichCaption
          html={itemAttributionHtml}
          as="div"
          className="met-figure-grid__item-attribution"
        />
      )}
    </figcaption>
  );

  return (
    <li className={itemClassName} style={itemStyle} ref={entranceRef}>
      {itemIsCaptionTop && captionBlock}
      {media}
      {!itemIsCaptionTop && captionBlock}
    </li>
  );
}

export function FigureGrid({
  images,
  title,
  caption,
  captionAlign,
  captionStyle,
  captionPosition,
  captionMinWidth,
  width,
  columns,
  layout,
  rowHeight,
  gap,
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
  loadAnimation,
  clickAction,
  zoomPan,
  lightbox,
  zoomable,
  maxZoom,
  container,
}: FigureGridProps & {
  // See Figure.tsx's identical parameter for what this is (an
  // @r2wc/core-injected ShadowRoot, deliberately excluded from the
  // public FigureGridProps type).
  container?: ShadowRoot;
}) {
  // See Figure.tsx's identical block - the same configurable baseline
  // (shared/componentDefaults.ts), just resolved for FigureGrid.
  const defaults = useFigureGridDefaults();
  const resolvedCaptionStyle = captionStyle ?? defaults.captionStyle;
  const resolvedCaptionAlign = captionAlign ?? defaults.captionAlign;
  const resolvedCaptionMinWidth = captionMinWidth ?? defaults.captionMinWidth;
  const resolvedLoadAnimation = loadAnimation ?? defaults.loadAnimation;
  const resolvedLayout = layout ?? defaults.layout;
  const resolvedColumns = columns ?? defaults.columns;
  const resolvedMaxZoom = maxZoom ?? defaults.maxZoom;
  const isZoomable =
    zoomable ?? (zoomPan === undefined ? defaults.zoomable : zoomPan);
  const isLightbox =
    lightbox ??
    (clickAction === undefined
      ? defaults.lightbox
      : clickAction === "lightbox");

  const applied = parseModifiers(modifiers, KNOWN_MODIFIERS, "met-figure-grid");
  // FigureGrid only has variant/captionPosition equivalents to Figure's
  // discoverable props AT THE CONTAINER LEVEL - no fit/position/
  // captionOverlay concept for the grid as a whole (each of those is a
  // per-item concept now - see GridItem above).
  if (variant) {
    addKnownModifier(
      applied,
      variant,
      KNOWN_MODIFIERS,
      "met-figure-grid",
      "variant",
    );
  }
  if (captionPosition === "top") applied.add("caption-top");
  const activeHoverEffects = parseModifiers(
    hoverEffect,
    KNOWN_HOVER_EFFECTS,
    "met-figure-grid (hover-effect)",
  );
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
  const lastTriggerRef = useRef<HTMLButtonElement | null>(null);

  const count = images?.length ?? 0;

  const className = [
    "met-figure-grid",
    ...Array.from(applied).map((m) => `met-figure-grid--${m}`),
    ...Array.from(activeHoverEffects).map((m) => `met-figure-grid--hover-${m}`),
    ...(isLightbox ? ["met-figure-grid--lightbox"] : []),
    ...(resolvedLayout === "row" ? ["met-figure-grid--layout-row"] : []),
    ...(title || caption ? ["met-figure-grid--has-caption"] : []),
  ].join(" ");

  // Shared styling tokens - see shared/frameStyleVars.ts (also used by
  // Figure). columns/rowHeight/gap are FigureGrid-only, applied separately.
  const gridStyle = buildFrameStyleVars({
    width,
    captionMinWidth: resolvedCaptionMinWidth,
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
  if (isPositive(resolvedColumns)) {
    setGridVar("--met-grid-columns", String(Math.floor(resolvedColumns)));
  }
  if (isPositive(rowHeight)) {
    setGridVar("--met-grid-row-height", `${rowHeight}px`);
  }
  if (isPositive(gap)) {
    setGridVar("--met-figure-gap", `${gap}px`);
  }

  const captionHtml = useCaptionHtml(title, caption, resolvedCaptionStyle);
  const captionMightNeedMath = mightContainMath(
    `${title ?? ""} ${caption ?? ""} ${images?.map((img) => `${img.title ?? ""} ${img.caption ?? ""} ${img.lightboxCaption ?? ""}`).join(" ") ?? ""}`,
  );
  useMathPreload(captionMightNeedMath);

  // Same lightboxCaption fallback chain as Figure (shared/
  // resolveLightboxCaption.ts), computed once for whichever image is
  // currently open rather than per-image - useCaptionHtml is a hook, so
  // it can't be called inside images.map().
  const current = galleryIndex !== null ? images[galleryIndex] : null;
  const currentLightboxSource = resolveLightboxCaptionSource({
    title: current?.title,
    caption: current?.caption ?? current?.alt,
    lightboxCaption: current?.lightboxCaption,
    hideLightboxCaption: current?.hideLightboxCaption,
    showLightboxCaption: current?.showLightboxCaption,
  });
  const currentLightboxCaptionHtml = useCaptionHtml(
    currentLightboxSource.title,
    currentLightboxSource.body,
    "default",
  );
  const currentLightboxAlign = current?.captionAlign ?? resolvedCaptionAlign;

  if (!Array.isArray(images) || images.length === 0) {
    return (
      <div className="met-figure-grid__error" role="alert">
        No images provided to &lt;met-figure-grid&gt;.
      </div>
    );
  }

  const captionBlock = captionHtml && (
    <RichCaption
      html={captionHtml}
      as="div"
      part="caption"
      className={`met-figure-grid__caption met-fill-width${resolvedCaptionAlign ? ` met-figure-grid__caption--${resolvedCaptionAlign}` : ""}${resolvedCaptionStyle !== "default" ? ` met-figure-grid__caption--style-${resolvedCaptionStyle}` : ""}`}
    />
  );

  // Only the currently open entry carries real captionHtml - Lightbox
  // only ever reads the entry at the current index, and navigating
  // recomputes current/currentLightboxCaptionHtml for the new one.
  const lightboxImages = images.map((img, i) => ({
    src: img.src,
    fullSrc: img.fullSrc,
    alt: img.alt ?? "",
    captionHtml: i === galleryIndex ? currentLightboxCaptionHtml : undefined,
    captionAlign: i === galleryIndex ? currentLightboxAlign : undefined,
  }));

  return (
    // display:contents - see Figure.tsx: the lightbox below is a sibling
    // of .met-figure-grid, not a descendant, so it needs these custom
    // properties applied at this level too.
    <div style={gridStyle}>
      <div className={className}>
        {isCaptionTop && captionBlock}
        <ul className="met-figure-grid__items" part="items">
          {images.map((img, i) => (
            <GridItem
              key={img.src}
              img={img}
              index={i}
              gridIsLightbox={isLightbox}
              gridLoadAnimation={resolvedLoadAnimation}
              gridCaptionAlign={resolvedCaptionAlign}
              gridCaptionStyleDefault={defaults.captionStyle}
              defaultFit={defaults.fit}
              onOpen={(idx, trigger) => {
                lastTriggerRef.current = trigger;
                open(idx);
              }}
            />
          ))}
        </ul>
        {!isCaptionTop && captionBlock}
      </div>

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
        maxZoom={resolvedMaxZoom}
      />
    </div>
  );
}
