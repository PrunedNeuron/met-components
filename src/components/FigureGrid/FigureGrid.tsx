import type { CSSProperties } from "react";
import { useCallback, useEffect, useRef, useState } from "react";
import { isNonNegative, isPositive, makeVarSetter } from "../../shared/cssVars";
import baseStyles from "../../shared/figure-base.css?inline";
import { CloseIcon } from "../../shared/icons";
import { getKatexCss } from "../../shared/katexStyles";
import { parseModifiers } from "../../shared/modifiers";
import type { CaptionStyle } from "../../shared/RichCaption";
import { RichCaption } from "../../shared/RichCaption";
import { SHADOW_PRESETS } from "../../shared/shadowPresets";
import { mightContainMath, useCaptionHtml } from "../../shared/useCaptionHtml";
import { CLOSE_ANIMATION_MS } from "../../shared/useDismissableOverlay";
import type { AnimationStyle } from "../../shared/useEntranceAnimation";
import { useEntranceAnimation } from "../../shared/useEntranceAnimation";
import { useImageLoadStatus } from "../../shared/useImageLoadStatus";
import { useLightboxZoom } from "../../shared/useLightboxZoom";
import { useScrollLock } from "../../shared/useScrollLock";
import styles from "./FigureGrid.css?inline";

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

export type GridImage = {
  src: string;
  alt?: string;
  // Same purpose as Figure's fullSrc prop - a separate, higher-resolution
  // image shown only in the gallery lightbox, letting the grid thumbnail
  // stay a small/optimized asset. Falls back to src when omitted.
  fullSrc?: string;
  // Per-image size override - applied as inline styles on the <img>
  // itself, so it always wins over either layout mode's own sizing rules
  // (inline style beats class rules at equal specificity, same pattern
  // used throughout this project for prop-driven overrides). Lets one
  // image in an otherwise-uniform grid or row break from the shared
  // sizing when an author genuinely needs that.
  width?: number; // px
  height?: number; // px
  // Per-image caption, independent of the grid's shared/overall caption
  // (title/caption props on FigureGrid itself) - same prop surface as
  // standalone Figure, reusing the exact same buildCaptionHtml/
  // sanitizeRichText/RichCaption pipeline (already shared, see
  // shared/RichCaption.tsx) rather than a separate implementation.
  // Defaults are independent of the grid-level captionStyle/captionAlign
  // props - an image without its own captionStyle gets "default", not
  // whatever the grid's shared caption happens to use.
  title?: string;
  caption?: string;
  captionAlign?: "left" | "center" | "right";
  captionStyle?: CaptionStyle;
};

export type FigureGridProps = {
  images: GridImage[];
  title?: string;
  caption?: string;
  captionAlign?: "left" | "center" | "right";
  captionStyle?: CaptionStyle;
  // Caps the whole grid's rendered width in px, matching Figure's own
  // `width` prop exactly. Defaults to filling 100% of the embedding
  // page's available width (see --dw-figure-max-width in
  // shared/figure-base.css) rather than a fixed viewport-relative
  // fraction - a reusable component shouldn't guess at a viewport-based
  // width, since the same viewport width can mean very different actual
  // available space depending on where it's embedded (e.g. a full
  // content column vs. a narrow sidebar).
  width?: number;
  columns?: number;
  // "grid" (default) is the existing column-count behavior, completely
  // unchanged - "row" is a new opt-in alternative where every image in a
  // row shares one common height and widths follow each image's own
  // aspect ratio, deliberately a simple flex-row pattern rather than a
  // full justified-gallery algorithm with per-row width-fitting math.
  layout?: "grid" | "row";
  // Only meaningful in layout="row" - the shared height every image is
  // scaled to. Has no effect in the default "grid" layout.
  rowHeight?: number; // px
  modifiers?: string;
  radius?: number;
  shadow?: "none" | "soft" | "medium" | "strong";
  accentColor?: string;
  background?: string;
  borderWidth?: number;
  borderColor?: string;
  borderOpacity?: number;

  hoverEffect?: string;
  hoverIntensity?: number;
  hoverDuration?: number;
  loadAnimation?: AnimationStyle;
  clickAction?: "none" | "lightbox";
  // Same purpose as Figure's zoomPan/maxZoom - opt-in mousewheel zoom +
  // drag-to-pan inside the gallery lightbox, off by default.
  zoomPan?: boolean;
  maxZoom?: number;
};

const ChevronLeft = () => (
  <svg
    viewBox="0 0 24 24"
    width="22"
    height="22"
    fill="none"
    stroke="currentColor"
    strokeWidth="2"
    aria-hidden="true"
  >
    <polyline points="15 18 9 12 15 6" />
  </svg>
);
const ChevronRight = () => (
  <svg
    viewBox="0 0 24 24"
    width="22"
    height="22"
    fill="none"
    stroke="currentColor"
    strokeWidth="2"
    aria-hidden="true"
  >
    <polyline points="9 18 15 12 9 6" />
  </svg>
);

function GridItem({
  img,
  index,
  isLightbox,
  loadAnimation,
  onOpen,
}: {
  img: GridImage;
  index: number;
  isLightbox: boolean;
  loadAnimation: AnimationStyle;
  onOpen: (index: number, trigger: HTMLButtonElement) => void;
}) {
  const delay = Math.min(index, MAX_STAGGERED_ITEMS) * STAGGER_STEP_SECONDS;
  const entranceRef = useEntranceAnimation<HTMLLIElement>(loadAnimation, delay);

  // Cached-image race fix and loading/error tracking - see
  // shared/useImageLoadStatus.ts. Previously this component had NO status
  // tracking at all for thumbnails: a broken image src just rendered as a
  // blank/broken-image icon with no error messaging, unlike Figure's
  // explicit error state. Bringing this to parity with Figure fixed both
  // gaps in one pass rather than porting just the race-condition half and
  // leaving the missing-error-state gap behind.
  const {
    status: imgStatus,
    setStatus: setImgStatus,
    imgRef,
  } = useImageLoadStatus(img.src);

  // Per-image width/height override - applied as an inline style, which
  // always wins over either layout mode's own CSS sizing rules (inline
  // beats class at equal specificity, the same pattern used everywhere
  // else in this project for prop-driven overrides). Undefined values
  // are simply omitted from the style object rather than set to "auto",
  // so an image with only `width` set still gets its height from
  // whichever layout mode is active.
  const sizeStyle: CSSProperties = {};
  if (img.width && Number.isFinite(img.width) && img.width > 0) {
    sizeStyle.width = `${img.width}px`;
  }
  if (img.height && Number.isFinite(img.height) && img.height > 0) {
    sizeStyle.height = `${img.height}px`;
  }

  const thumb =
    imgStatus === "error" ? (
      <div className="dw-figure-grid__thumb-error" role="alert">
        Image failed to load
      </div>
    ) : (
      <img
        ref={imgRef}
        className={`dw-figure-grid__thumb${imgStatus === "loading" ? " dw-figure-grid__thumb--loading" : ""}`}
        src={img.src}
        alt={img.alt ?? ""}
        style={sizeStyle}
        // See Figure.tsx for why loading="lazy" was deliberately removed.
        decoding="async"
        onLoad={() => setImgStatus("loaded")}
        onError={() => setImgStatus("error")}
      />
    );

  // Per-image caption - same buildCaptionHtml/sanitizeRichText/
  // RichCaption pipeline Figure and FigureGrid's own shared caption
  // already use (see shared/RichCaption.tsx), just applied per-item here.
  // Independent of the grid-level captionStyle/captionAlign props - an
  // image without its own captionStyle explicitly set gets "default", not
  // whatever style the grid's shared caption happens to be using.
  const itemCaptionStyle = img.captionStyle ?? "default";
  const itemCaptionHtml = useCaptionHtml(
    img.title,
    img.caption,
    itemCaptionStyle,
  );

  return (
    <li className="dw-figure-grid__item" ref={entranceRef}>
      {isLightbox && imgStatus !== "error" ? (
        <button
          type="button"
          className="dw-figure-grid__thumb-button"
          aria-label={`View larger: ${img.alt || `image ${index + 1}`}`}
          onClick={(e) => onOpen(index, e.currentTarget)}
        >
          {thumb}
        </button>
      ) : (
        thumb
      )}
      {itemCaptionHtml && (
        <RichCaption
          html={itemCaptionHtml}
          as="figcaption"
          className={`dw-figure-grid__item-caption dw-fill-width${img.captionAlign ? ` dw-figure-grid__item-caption--${img.captionAlign}` : ""}${itemCaptionStyle !== "default" ? ` dw-figure-grid__item-caption--style-${itemCaptionStyle}` : ""}`}
        />
      )}
    </li>
  );
}

export function FigureGrid({
  images,
  title,
  caption,
  captionAlign,
  captionStyle = "default",
  width,
  columns,
  layout = "grid",
  rowHeight,
  modifiers,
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
  clickAction = "none",
  zoomPan = false,
  maxZoom,
}: FigureGridProps) {
  const applied = parseModifiers(
    modifiers,
    KNOWN_MODIFIERS,
    "wiki-figure-grid",
  );
  const activeHoverEffects = parseModifiers(
    hoverEffect,
    KNOWN_HOVER_EFFECTS,
    "wiki-figure-grid (hover-effect)",
  );
  const isLightbox = clickAction === "lightbox";
  const isCaptionTop = applied.has("caption-top");

  const [galleryIndex, setGalleryIndex] = useState<number | null>(null);
  const [galleryClosing, setGalleryClosing] = useState(false);
  const closeButtonRef = useRef<HTMLButtonElement>(null);
  const lastTriggerRef = useRef<HTMLButtonElement | null>(null);

  const isOpen = galleryIndex !== null;
  const count = images?.length ?? 0;

  // galleryIndex (and therefore isOpen) only gets set back to null once
  // the close animation actually finishes - see closeGallery/the
  // galleryClosing effect below - so this already covers the whole
  // open+closing span, same as Figure's lightboxOpen. See useScrollLock.
  useScrollLock(isOpen);

  const {
    isZoomed,
    imgRef: zoomImgRef,
    viewportRef: zoomViewportRef,
    imgStyle: zoomImgStyle,
    reset: resetZoom,
    onPointerDown: onZoomPointerDown,
    onPointerMove: onZoomPointerMove,
    onPointerUp: onZoomPointerUp,
  } = useLightboxZoom(zoomPan, maxZoom);

  const goTo = (i: number) => {
    if (count === 0) return;
    setGalleryIndex(((i % count) + count) % count); // wraps both directions
  };

  // See useDismissableOverlay for the full rationale - the same "don't
  // just instantly unmount" problem applies here, but the gallery needs
  // to remember WHICH image was showing throughout the closing animation
  // (galleryIndex doubles as both "is it open" and "which image"), which
  // doesn't fit that hook's plain open/closed shape - so this repeats the
  // same technique inline rather than forcing a mismatched shared hook.
  const closeGallery = useCallback(() => {
    const reduceMotion =
      typeof window.matchMedia === "function" &&
      window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (reduceMotion) {
      setGalleryIndex(null);
      return;
    }
    setGalleryClosing(true);
  }, []);

  useEffect(() => {
    if (!galleryClosing) return;
    const timer = setTimeout(() => {
      setGalleryClosing(false);
      setGalleryIndex(null);
    }, CLOSE_ANIMATION_MS);
    return () => clearTimeout(timer);
  }, [galleryClosing]);

  // Resets zoom whenever galleryIndex changes for ANY reason - opening,
  // navigating prev/next (whether via the on-screen buttons or arrow
  // keys), or closing. One effect keyed on the value itself covers all
  // of those uniformly, rather than needing a separate resetZoom() call
  // duplicated at every place galleryIndex can change (goTo, the
  // keyboard handler, closeGallery's eventual null) - staying zoomed in
  // while flipping to a different photo would be confusing (the new
  // image would open already zoomed into a point that only meant
  // something for the previous one).
  // biome-ignore lint/correctness/useExhaustiveDependencies: galleryIndex is an intentional trigger dependency, not read inside the effect body - resetZoom() should re-run every time the index changes for ANY reason (open, navigate, close), which is exactly what this dependency achieves; removing it (as an automated "unnecessary dependency" fix would) breaks that intent entirely.
  useEffect(() => {
    resetZoom();
  }, [galleryIndex, resetZoom]);

  useEffect(() => {
    if (!isOpen) return;
    // See the matching comment in Figure.tsx - preventScroll:true here for
    // the same reason: without it, this focus call fights with
    // useScrollLock's scroll-position restoration.
    closeButtonRef.current?.focus({ preventScroll: true });
    const onKeyDown = (e: globalThis.KeyboardEvent) => {
      if (e.key === "Escape") closeGallery();
      if (e.key === "ArrowLeft")
        setGalleryIndex((i) => (i === null ? i : (i - 1 + count) % count));
      if (e.key === "ArrowRight")
        setGalleryIndex((i) => (i === null ? i : (i + 1) % count));
    };
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("keydown", onKeyDown);
      lastTriggerRef.current?.focus({ preventScroll: true });
    };
  }, [isOpen, count, closeGallery]);

  const className = [
    "dw-figure-grid",
    ...Array.from(applied).map((m) => `dw-figure-grid--${m}`),
    ...Array.from(activeHoverEffects).map((m) => `dw-figure-grid--hover-${m}`),
    ...(isLightbox ? ["dw-figure-grid--lightbox"] : []),
    // "grid" is the default/unchanged path - no extra class, exactly
    // matching pre-existing markup so nothing about current pages moves.
    ...(layout === "row" ? ["dw-figure-grid--layout-row"] : []),
  ].join(" ");

  const gridStyle: CSSProperties = { display: "contents" };
  const setVar = makeVarSetter(gridStyle);
  if (isPositive(width)) setVar("--dw-figure-max-width", `${width}px`);
  if (isPositive(columns))
    setVar("--dw-grid-columns", String(Math.floor(columns)));
  if (isPositive(rowHeight)) setVar("--dw-grid-row-height", `${rowHeight}px`);
  if (isNonNegative(radius)) setVar("--dw-figure-radius", `${radius}px`);
  setVar("--dw-figure-shadow", shadow ? SHADOW_PRESETS[shadow] : undefined);
  setVar("--dw-figure-accent", accentColor);
  setVar("--dw-figure-bg", background);
  if (isNonNegative(borderWidth)) {
    setVar("--dw-figure-border-width", `${borderWidth}px`);
  }
  setVar("--dw-figure-border-color", borderColor);
  if (borderOpacity !== undefined && Number.isFinite(borderOpacity)) {
    setVar(
      "--dw-figure-border-opacity",
      String(Math.min(Math.max(borderOpacity, 0), 1)),
    );
  }
  if (isNonNegative(hoverIntensity)) {
    setVar("--dw-figure-hover-intensity", String(hoverIntensity));
  }
  if (isNonNegative(hoverDuration)) {
    setVar("--dw-figure-hover-duration", `${hoverDuration}s`);
  }

  // Same rich-caption pipeline as Figure - see RichCaption.tsx. Per-image
  // alt text (thumbnails, lightbox) stays plain text deliberately: alt
  // attributes are supposed to be a plain description, HTML there
  // wouldn't make semantic sense.
  const captionHtml = useCaptionHtml(title, caption, captionStyle);
  const captionMightNeedKatexCss = mightContainMath(
    `${title ?? ""} ${caption ?? ""} ${images?.map((img) => `${img.title ?? ""} ${img.caption ?? ""}`).join(" ") ?? ""}`,
  );

  if (!Array.isArray(images) || images.length === 0) {
    return (
      <>
        <style>{baseStyles}</style>
        <style>{styles}</style>
        <div className="dw-figure-grid__error" role="alert">
          No images provided to &lt;wiki-figure-grid&gt;.
        </div>
      </>
    );
  }

  const captionBlock = captionHtml && (
    <RichCaption
      html={captionHtml}
      as="div"
      className={`dw-figure-grid__caption dw-fill-width${captionAlign ? ` dw-figure-grid__caption--${captionAlign}` : ""}${captionStyle !== "default" ? ` dw-figure-grid__caption--style-${captionStyle}` : ""}`}
    />
  );

  const current = galleryIndex !== null ? images[galleryIndex] : null;

  return (
    // display:contents - same fix as Figure.tsx, see the :host comment in
    // FigureGrid.css for why this is needed: the lightbox below is a
    // sibling of .dw-figure-grid, not a descendant of it, so custom
    // properties scoped only to .dw-figure-grid never reached it.
    <div style={gridStyle}>
      {captionMightNeedKatexCss && <style>{getKatexCss()}</style>}
      <style>{baseStyles}</style>
      <style>{styles}</style>
      <div className={className}>
        {isCaptionTop && captionBlock}
        <ul className="dw-figure-grid__items">
          {images.map((img, i) => (
            <GridItem
              key={img.src}
              img={img}
              index={i}
              isLightbox={isLightbox}
              loadAnimation={loadAnimation}
              onOpen={(index, trigger) => {
                lastTriggerRef.current = trigger;
                goTo(index);
              }}
            />
          ))}
        </ul>
        {!isCaptionTop && captionBlock}
      </div>

      {isOpen && current && (
        <div
          className={`dw-lightbox${galleryClosing ? " dw-lightbox--closing" : ""}`}
          role="dialog"
          aria-modal="true"
          aria-label={current.alt || "Image"}
        >
          {/** biome-ignore lint/a11y/useKeyWithClickEvents: backdrop dismiss is a pointer-only convenience; Escape and the close button already cover keyboard/AT users. */}
          {/** biome-ignore lint/a11y/noStaticElementInteractions: purely a dismiss target, not content. */}
          <div
            className="dw-lightbox-backdrop"
            onClick={() => closeGallery()}
          />

          <button
            ref={closeButtonRef}
            type="button"
            className="dw-lightbox-icon-btn dw-figure-grid__lightbox-close"
            onClick={() => closeGallery()}
            aria-label="Close"
          >
            <CloseIcon />
          </button>

          {count > 1 && (
            <>
              <button
                type="button"
                className="dw-lightbox-icon-btn dw-figure-grid__lightbox-prev"
                onClick={() => goTo((galleryIndex as number) - 1)}
                aria-label="Previous image"
              >
                <ChevronLeft />
              </button>
              <button
                type="button"
                className="dw-lightbox-icon-btn dw-figure-grid__lightbox-next"
                onClick={() => goTo((galleryIndex as number) + 1)}
                aria-label="Next image"
              >
                <ChevronRight />
              </button>
            </>
          )}

          <figure className="dw-figure-grid__lightbox-figure">
            <div
              className={`dw-lightbox-viewport${isZoomed ? " dw-lightbox-viewport--zoomed" : ""}`}
              ref={zoomViewportRef}
              onPointerDown={onZoomPointerDown}
              onPointerMove={onZoomPointerMove}
              onPointerUp={onZoomPointerUp}
              onPointerCancel={onZoomPointerUp}
            >
              <img
                ref={zoomImgRef}
                className="dw-figure-grid__lightbox-img"
                style={zoomImgStyle}
                src={current.fullSrc || current.src}
                alt={current.alt ?? ""}
              />
            </div>
            {current.alt && (
              <figcaption
                className={`dw-figure-grid__lightbox-caption dw-fill-width dw-lightbox-caption-collapsible${isZoomed ? " dw-lightbox-caption--collapsed" : ""}`}
              >
                {current.alt}
              </figcaption>
            )}
            {count > 1 && (
              <div className="dw-figure-grid__lightbox-counter">
                {(galleryIndex as number) + 1} / {count}
              </div>
            )}
          </figure>
        </div>
      )}
    </div>
  );
}
