import type { CSSProperties } from "react";
import { useEffect, useRef } from "react";
import { isPositive, makeVarSetter } from "../../shared/cssVars";
import { FIGURE_REQUEST_OPEN_EVENT } from "../../shared/figureEvents";
import type { FrameProps } from "../../shared/frameProps";
import { buildFrameStyleVars } from "../../shared/frameStyleVars";
import { dispatchHostEvent } from "../../shared/hostEvents";
import { Lightbox } from "../../shared/Lightbox";
import { addKnownModifier, parseModifiers } from "../../shared/modifiers";
import type { CaptionStyle } from "../../shared/RichCaption";
import { RichCaption } from "../../shared/RichCaption";
import { useAttributionHtml } from "../../shared/useAttributionHtml";
import { mightContainMath, useCaptionHtml } from "../../shared/useCaptionHtml";
import type { AnimationStyle } from "../../shared/useEntranceAnimation";
import { useEntranceAnimation } from "../../shared/useEntranceAnimation";
import { useFigureChildren } from "../../shared/useFigureChildren";
import { useImageLoadStatus } from "../../shared/useImageLoadStatus";
import { useLightboxState } from "../../shared/useLightboxState";
import { useMathPreload } from "../../shared/useMathPreload";
import { parseFigureSpecs } from "./figureSpec.schema";

// Pure layout/style modifiers only - see Figure.tsx for the same
// trigger-based split (modifiers = static, hoverEffect = hover,
// loadAnimation = scroll, clickAction = click).
const KNOWN_MODIFIERS = ["outline", "card", "frame", "caption-top"] as const;

const KNOWN_HOVER_EFFECTS = ["zoom"] as const;

// Caps the stagger spread so a grid of 20+ images doesn't make someone
// wait through a long tail of delayed reveals - beyond this many items,
// later ones animate at the same delay as the last staggered one instead
// of getting progressively later.
const MAX_STAGGERED_ITEMS = 8;
const STAGGER_STEP_SECONDS = 0.06;

export type FigureSpec = {
  /** Image URL — any format the browser supports. */
  src: string;
  /** Accessible alt text. */
  alt?: string;
  /** Separate, higher-resolution image shown only in the gallery lightbox. */
  fullSrc?: string;
  /**
   * Standard HTML `srcset` for this thumbnail — see Figure's own `srcset`
   * prop for the full explanation. Applies to the grid thumbnail only,
   * never the gallery lightbox (which always shows `fullSrc`/`src`).
   */
  srcset?: string;
  /** Standard HTML `sizes`, paired with a width-descriptor `srcset` above. */
  sizes?: string;
  /** Per-image width override, in px - wins over either layout mode's own sizing. */
  width?: number; // px
  /** Per-image height override, in px. */
  height?: number; // px
  /** Per-image title, independent of the grid's shared caption. */
  title?: string;
  /** Per-image caption, independent of the grid's shared caption. */
  caption?: string;
  captionAlign?: "left" | "center" | "right";
  captionStyle?: CaptionStyle;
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

export type FigureGridProps = FrameProps & {
  /**
   * The images to display, in order (legacy/data API). Ignored when the
   * grid instead has one or more nested `<met-figure>`/`<wiki-figure>`
   * children in its light DOM (design.md §31's slotted-composition
   * grammar) — see `useFigureChildren`. Required only when there are no
   * such children.
   */
  images?: FigureSpec[];
  /** Shared title shown for the whole grid. */
  title?: string;
  /** Shared caption shown for the whole grid. */
  caption?: string;
  /** Max width in px. */
  width?: number;
  /** Number of columns in the default `"grid"` layout. */
  columns?: number;
  /**
   * `"grid"` (default): fixed column count. `"row"`: every image in a
   * row shares one common height, widths follow each image's own aspect ratio.
   * @default "grid"
   */
  layout?: "grid" | "row";
  /** Shared row height in px. Only meaningful when `layout="row"`. */
  rowHeight?: number; // px
};

function GridItem({
  img,
  index,
  isLightbox,
  loadAnimation,
  onOpen,
}: {
  img: FigureSpec;
  index: number;
  isLightbox: boolean;
  loadAnimation: AnimationStyle;
  onOpen: (index: number, trigger: HTMLButtonElement) => void;
}) {
  const delay = Math.min(index, MAX_STAGGERED_ITEMS) * STAGGER_STEP_SECONDS;
  const entranceRef = useEntranceAnimation<HTMLLIElement>(loadAnimation, delay);

  const {
    status: imgStatus,
    setStatus: setImgStatus,
    imgRef,
  } = useImageLoadStatus(img.src);

  const sizeStyle: CSSProperties = {};
  if (img.width && Number.isFinite(img.width) && img.width > 0) {
    sizeStyle.width = `${img.width}px`;
  }
  if (img.height && Number.isFinite(img.height) && img.height > 0) {
    sizeStyle.height = `${img.height}px`;
  }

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
        alt={img.alt ?? ""}
        style={sizeStyle}
        // See Figure.tsx: loading="lazy" is unreliable inside a Shadow DOM.
        decoding="async"
        onLoad={() => setImgStatus("loaded")}
        onError={() => setImgStatus("error")}
      />
    );

  // Independent of the grid-level captionStyle - an image without its own
  // style set gets "default", not whatever the shared caption uses.
  const itemCaptionStyle = img.captionStyle ?? "default";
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

  return (
    <li
      className={`met-figure-grid__item${hasCaptionContent ? " met-figure-grid__item--has-caption" : ""}`}
      ref={entranceRef}
    >
      {/* A bare <figcaption> directly under <li> (no enclosing <figure>)
          isn't valid HTML - <figcaption>'s only conforming parent is a
          <figure>. display:contents makes this wrapper a pure semantic
          fix with zero visual/layout footprint - see FigureGrid.css's
          own comment on this class for why every existing sizing rule
          below still targets .met-figure-grid__item directly rather than
          needing to reach through this new wrapper. */}
      <figure className="met-figure-grid__item-figure">
        {isLightbox && imgStatus !== "error" ? (
          <button
            type="button"
            className="met-figure-grid__thumb-button"
            aria-label={`View larger: ${img.alt || `image ${index + 1}`}`}
            onClick={(e) => onOpen(index, e.currentTarget)}
          >
            {thumb}
          </button>
        ) : (
          thumb
        )}
        {hasCaptionContent && (
          <figcaption
            className={`met-figure-grid__item-caption met-fill-width${img.captionAlign ? ` met-figure-grid__item-caption--${img.captionAlign}` : ""}${itemCaptionStyle !== "default" ? ` met-figure-grid__item-caption--style-${itemCaptionStyle}` : ""}`}
          >
            {itemCaptionHtml && (
              <RichCaption html={itemCaptionHtml} as="span" />
            )}
            {itemAttributionHtml && (
              <RichCaption
                html={itemAttributionHtml}
                as="div"
                className="met-figure-grid__item-attribution"
              />
            )}
          </figcaption>
        )}
      </figure>
    </li>
  );
}

export function FigureGrid({
  images,
  title,
  caption,
  captionAlign,
  captionStyle = "default",
  captionPosition,
  captionMinWidth,
  width,
  columns,
  layout = "grid",
  rowHeight,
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
}: FigureGridProps & {
  // See Figure.tsx's identical parameter for what this is (the
  // custom-element adapter's injected ShadowRoot, deliberately excluded
  // from the public FigureGridProps type).
  container?: ShadowRoot;
}) {
  // Validates the legacy images JSON entry-by-entry (figureSpec.schema.ts) -
  // a malformed entry is dropped with a console diagnostic, not a
  // gallery-wide failure. Always an array (never undefined), which is
  // what lets every use below drop the `images?`/`images ?? []` guards
  // the raw prop itself would otherwise need everywhere it's read.
  const validImages = parseFigureSpecs(images);

  const isZoomable = zoomable ?? zoomPan ?? false;
  const applied = parseModifiers(modifiers, KNOWN_MODIFIERS, "met-figure-grid");
  // FigureGrid only has variant/captionPosition equivalents to Figure's
  // discoverable props - no fit/position/captionOverlay concept here.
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
  const isLightbox = lightbox ?? clickAction === "lightbox";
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
  const figureChildren = useFigureChildren(container);
  const hasSlottedChildren = figureChildren.length > 0;

  const count = hasSlottedChildren ? figureChildren.length : validImages.length;

  // The interceptable half of design.md §31's request/cancel pattern
  // (see shared/figureEvents.ts, Figure.tsx's own `handleOpen`): every
  // slotted Figure child fires met-figure-request-open before opening
  // its own individual lightbox. A grid that itself wants a shared
  // gallery (isLightbox) claims that request instead, opening its own
  // lightbox at that child's index - a grid that doesn't (the default)
  // leaves it alone, so each child Figure keeps behaving exactly like a
  // fully standalone one, unaffected by being nested here at all.
  useEffect(() => {
    if (!isLightbox) return;
    const hostEl = (container as ShadowRoot | undefined)?.host;
    if (!(hostEl instanceof HTMLElement)) return;

    function onRequestOpen(e: Event) {
      const target = e.target;
      if (!(target instanceof HTMLElement)) return;
      const idx = figureChildren.findIndex((c) => c.element === target);
      if (idx === -1) return;
      e.preventDefault();
      lastTriggerRef.current = target;
      open(idx);
    }

    hostEl.addEventListener(FIGURE_REQUEST_OPEN_EVENT, onRequestOpen);
    return () => {
      hostEl.removeEventListener(FIGURE_REQUEST_OPEN_EVENT, onRequestOpen);
    };
  }, [container, isLightbox, figureChildren, open]);

  const className = [
    "met-figure-grid",
    ...Array.from(applied).map((m) => `met-figure-grid--${m}`),
    ...Array.from(activeHoverEffects).map((m) => `met-figure-grid--hover-${m}`),
    ...(isLightbox ? ["met-figure-grid--lightbox"] : []),
    ...(layout === "row" ? ["met-figure-grid--layout-row"] : []),
    ...(title || caption ? ["met-figure-grid--has-caption"] : []),
  ].join(" ");

  // Shared styling tokens - see shared/frameStyleVars.ts (also used by
  // Figure). columns/rowHeight are FigureGrid-only, applied separately.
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
  if (isPositive(columns)) {
    setGridVar("--met-grid-columns", String(Math.floor(columns)));
  }
  if (isPositive(rowHeight)) {
    setGridVar("--met-grid-row-height", `${rowHeight}px`);
  }

  const captionHtml = useCaptionHtml(title, caption, captionStyle);
  const captionMightNeedMath = mightContainMath(
    `${title ?? ""} ${caption ?? ""} ${validImages.map((img) => `${img.title ?? ""} ${img.caption ?? ""} ${img.lightboxCaption ?? ""}`).join(" ")}`,
  );
  useMathPreload(captionMightNeedMath);

  // Same lightboxCaption fallback chain as Figure, computed once for
  // whichever image is currently open rather than per-image -
  // useCaptionHtml is a hook, so it can't be called inside images.map().
  // Legacy `images`-path only - a slotted child already resolves and
  // reports its own lightboxCaptionHtml on its descriptor (see
  // lightboxImages below), with no fallback chain to re-derive here.
  const current =
    !hasSlottedChildren && galleryIndex !== null
      ? validImages[galleryIndex]
      : null;
  const currentLightboxDisabled =
    current?.lightboxCaption === "false" ||
    current?.hideLightboxCaption === true;
  const currentLightboxBody = currentLightboxDisabled
    ? ""
    : (current?.lightboxCaption ?? current?.caption ?? current?.alt ?? "");
  const currentLightboxTitle = currentLightboxDisabled
    ? ""
    : (current?.title ?? "");
  const currentLightboxCaptionHtml = useCaptionHtml(
    currentLightboxTitle,
    currentLightboxBody,
    "default",
  );

  if (!hasSlottedChildren && validImages.length === 0) {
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
      className={`met-figure-grid__caption met-fill-width${captionAlign ? ` met-figure-grid__caption--${captionAlign}` : ""}${captionStyle !== "default" ? ` met-figure-grid__caption--style-${captionStyle}` : ""}`}
    />
  );

  // Slotted mode: every child already resolved and sanitized its own
  // lightboxCaptionHtml (see figureDescriptor.ts) before ever reporting
  // its descriptor, so every entry can carry its real captionHtml right
  // away - unlike the legacy path below, there's no per-render hook call
  // needed to compute it lazily for just the current entry.
  //
  // Legacy path: only the currently open entry carries real captionHtml -
  // Lightbox only ever reads the entry at the current index, and
  // navigating recomputes current/currentLightboxCaptionHtml for the new
  // one.
  const lightboxImages = hasSlottedChildren
    ? figureChildren.map((child) => ({
        src: child.descriptor?.src ?? "",
        fullSrc: child.descriptor?.fullSrc,
        alt: child.descriptor?.alt ?? "",
        captionHtml: child.descriptor?.lightboxCaptionHtml,
        captionAlign: child.descriptor?.captionAlign,
      }))
    : validImages.map((img, i) => ({
        src: img.src,
        fullSrc: img.fullSrc,
        alt: img.alt ?? "",
        captionHtml:
          i === galleryIndex ? currentLightboxCaptionHtml : undefined,
      }));

  return (
    // display:contents - see Figure.tsx: the lightbox below is a sibling
    // of .met-figure-grid, not a descendant, so it needs these custom
    // properties applied at this level too.
    <div style={gridStyle}>
      <div className={className}>
        {isCaptionTop && captionBlock}
        <ul className="met-figure-grid__items" part="items">
          {hasSlottedChildren
            ? figureChildren.map((child) => (
                <li
                  key={child.slotName}
                  className="met-figure-grid__item met-figure-grid__item--slotted"
                >
                  <slot name={child.slotName} />
                </li>
              ))
            : validImages.map((img, i) => (
                <GridItem
                  key={img.src}
                  img={img}
                  index={i}
                  isLightbox={isLightbox}
                  loadAnimation={loadAnimation}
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
        maxZoom={maxZoom}
      />
    </div>
  );
}
