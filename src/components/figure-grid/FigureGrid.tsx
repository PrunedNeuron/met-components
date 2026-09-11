import type { CSSProperties } from "react";
import { useRef } from "react";
import { isPositive, makeVarSetter } from "../../shared/cssVars";
import type { FrameProps } from "../../shared/frameProps";
import { buildFrameStyleVars } from "../../shared/frameStyleVars";
import { Lightbox } from "../../shared/Lightbox";
import { addKnownModifier, parseModifiers } from "../../shared/modifiers";
import type { CaptionStyle } from "../../shared/RichCaption";
import { RichCaption } from "../../shared/RichCaption";
import { mightContainMath, useCaptionHtml } from "../../shared/useCaptionHtml";
import type { AnimationStyle } from "../../shared/useEntranceAnimation";
import { useEntranceAnimation } from "../../shared/useEntranceAnimation";
import { useImageLoadStatus } from "../../shared/useImageLoadStatus";
import { useLightboxState } from "../../shared/useLightboxState";
import { useMathPreload } from "../../shared/useMathPreload";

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
  /** Image URL — any format the browser supports. */
  src: string;
  /** Accessible alt text. */
  alt?: string;
  // Same purpose as Figure's fullSrc prop - a separate, higher-resolution
  // image shown only in the gallery lightbox, letting the grid thumbnail
  // stay a small/optimized asset. Falls back to src when omitted.
  /** Separate, higher-resolution image shown only in the gallery lightbox. */
  fullSrc?: string;
  // Per-image size override - applied as inline styles on the <img>
  // itself, so it always wins over either layout mode's own sizing rules.
  /** Per-image width override, in px. */
  width?: number; // px
  /** Per-image height override, in px. */
  height?: number; // px
  // Per-image caption, independent of the grid's shared/overall caption
  // (title/caption props on FigureGrid itself) - same prop surface as
  // standalone Figure, reusing the exact same caption pipeline.
  /** Per-image title, independent of the grid's shared caption. */
  title?: string;
  /** Per-image caption, independent of the grid's shared caption. */
  caption?: string;
  captionAlign?: "left" | "center" | "right";
  captionStyle?: CaptionStyle;
  // Same convention as Figure's lightboxCaption prop - overrides what
  // shows in the gallery lightbox for THIS image specifically. Falls back
  // to this image's own title/caption (or, failing that, alt) when
  // omitted. The literal string "false" hides the lightbox caption for
  // this image entirely.
  /** Overrides this image's gallery-lightbox caption. `"false"` hides it entirely. */
  lightboxCaption?: string;
  // A real boolean alternative to the "false" string convention above -
  // see Figure's hideLightboxCaption for the full rationale. Since
  // GridImage is a plain JS/JSON object (not an HTML attribute), a real
  // boolean here was always straightforward, not just newly-convenient
  // the way it is for Figure's own HTML-attribute equivalent.
  /** Hides this image's gallery-lightbox caption entirely. */
  hideLightboxCaption?: boolean;
};

export type FigureGridProps = FrameProps & {
  /** The images to display, in order. */
  images: GridImage[];
  /** Shared title shown for the whole grid. */
  title?: string;
  /** Shared caption shown for the whole grid. */
  caption?: string;
  /** Max width in px. */
  width?: number;
  /** Number of columns in the default `"grid"` layout. */
  columns?: number;
  // "grid" (default) is the existing column-count behavior - "row" is an
  // opt-in alternative where every image in a row shares one common
  // height and widths follow each image's own aspect ratio.
  /**
   * `"grid"` (default): fixed column count. `"row"`: every image in a
   * row shares one common height, widths follow each image's own aspect ratio.
   * @default "grid"
   */
  layout?: "grid" | "row";
  // Only meaningful in layout="row" - the shared height every image is
  // scaled to. Has no effect in the default "grid" layout.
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
  img: GridImage;
  index: number;
  isLightbox: boolean;
  loadAnimation: AnimationStyle;
  onOpen: (index: number, trigger: HTMLButtonElement) => void;
}) {
  const delay = Math.min(index, MAX_STAGGERED_ITEMS) * STAGGER_STEP_SECONDS;
  const entranceRef = useEntranceAnimation<HTMLLIElement>(loadAnimation, delay);

  // Cached-image race fix and loading/error tracking - see
  // shared/useImageLoadStatus.ts.
  const {
    status: imgStatus,
    setStatus: setImgStatus,
    imgRef,
  } = useImageLoadStatus(img.src);

  // Per-image width/height override - applied as an inline style, which
  // always wins over either layout mode's own CSS sizing rules.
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
        alt={img.alt ?? ""}
        style={sizeStyle}
        // See Figure.tsx for why loading="lazy" was deliberately removed.
        decoding="async"
        onLoad={() => setImgStatus("loaded")}
        onError={() => setImgStatus("error")}
      />
    );

  // Per-image caption - same caption pipeline Figure and FigureGrid's own
  // shared caption already use. Independent of the grid-level
  // captionStyle/captionAlign props - an image without its own
  // captionStyle explicitly set gets "default", not whatever style the
  // grid's shared caption happens to be using.
  const itemCaptionStyle = img.captionStyle ?? "default";
  const itemCaptionHtml = useCaptionHtml(
    img.title,
    img.caption,
    itemCaptionStyle,
  );

  return (
    <li
      className={`met-figure-grid__item${itemCaptionHtml ? " met-figure-grid__item--has-caption" : ""}`}
      ref={entranceRef}
    >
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
      {itemCaptionHtml && (
        <RichCaption
          html={itemCaptionHtml}
          as="figcaption"
          className={`met-figure-grid__item-caption met-fill-width${img.captionAlign ? ` met-figure-grid__item-caption--${img.captionAlign}` : ""}${itemCaptionStyle !== "default" ? ` met-figure-grid__item-caption--style-${itemCaptionStyle}` : ""}`}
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
}: FigureGridProps) {
  // See Figure.tsx's own comment on this same pattern - the new-name
  // prop wins whenever explicitly set, falling back to the legacy prop
  // only when genuinely absent.
  const isZoomable = zoomable ?? zoomPan ?? false;
  const applied = parseModifiers(modifiers, KNOWN_MODIFIERS, "met-figure-grid");
  // Discoverable-prop alternatives to modifiers="..." tokens (Phase 2b) -
  // see shared/frameProps.ts and Figure.tsx for the full rationale.
  // FigureGrid only has variant/captionPosition equivalents - it has no
  // modifiers="natural"/"fit"/"float-left"/etc. concept at all.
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
  } = useLightboxState();
  const lastTriggerRef = useRef<HTMLButtonElement | null>(null);

  const count = images?.length ?? 0;

  const className = [
    "met-figure-grid",
    ...Array.from(applied).map((m) => `met-figure-grid--${m}`),
    ...Array.from(activeHoverEffects).map((m) => `met-figure-grid--hover-${m}`),
    ...(isLightbox ? ["met-figure-grid--lightbox"] : []),
    // "grid" is the default/unchanged path - no extra class, exactly
    // matching pre-existing markup so nothing about current pages moves.
    ...(layout === "row" ? ["met-figure-grid--layout-row"] : []),
    ...(title || caption ? ["met-figure-grid--has-caption"] : []),
  ].join(" ");

  // Shared styling tokens - see shared/frameStyleVars.ts, the single
  // implementation Figure.tsx also uses. columns/rowHeight are applied
  // separately right after: they're FigureGrid-only (Figure has no
  // equivalent concept), so they don't belong in the genuinely-shared set.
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

  // Same rich-caption pipeline as Figure - see RichCaption.tsx. Per-image
  // alt text (thumbnails, lightbox) stays plain text deliberately: alt
  // attributes are supposed to be a plain description, HTML there
  // wouldn't make semantic sense.
  const captionHtml = useCaptionHtml(title, caption, captionStyle);
  const captionMightNeedMath = mightContainMath(
    `${title ?? ""} ${caption ?? ""} ${images?.map((img) => `${img.title ?? ""} ${img.caption ?? ""} ${img.lightboxCaption ?? ""}`).join(" ") ?? ""}`,
  );
  useMathPreload(captionMightNeedMath);

  // Same lightboxCaption fallback chain as Figure, applied to whichever
  // image is CURRENTLY open - not precomputed for every image up front.
  // This mirrors exactly how the pre-refactor code worked (one
  // useCaptionHtml call for `current`, not one per image), which matters
  // for more than just avoiding wasted work: useCaptionHtml is a React
  // hook, so it can only be called a fixed number of times per render,
  // never inside images.map() - always calling it once, unconditionally,
  // for whatever `current` resolves to (using an empty title/body when
  // the gallery is closed) is what satisfies the Rules of Hooks here.
  const current = galleryIndex !== null ? images[galleryIndex] : null;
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
      className={`met-figure-grid__caption met-fill-width${captionAlign ? ` met-figure-grid__caption--${captionAlign}` : ""}${captionStyle !== "default" ? ` met-figure-grid__caption--style-${captionStyle}` : ""}`}
    />
  );

  // Builds the shared Lightbox's image list from GridImage[]. Only the
  // CURRENTLY OPEN entry (galleryIndex) carries real captionHtml (see
  // currentLightboxCaptionHtml above) - every other entry's captionHtml
  // stays undefined, which is safe because the shared Lightbox component
  // only ever reads `images[index].captionHtml` for whichever index is
  // actually current; the moment prev/next navigation changes that
  // index, this component re-renders, `current`/currentLightboxCaptionHtml
  // above are recomputed for the NEW index, and this array is rebuilt
  // with THAT entry now populated instead.
  const lightboxImages = images.map((img, i) => ({
    src: img.src,
    fullSrc: img.fullSrc,
    alt: img.alt ?? "",
    captionHtml: i === galleryIndex ? currentLightboxCaptionHtml : undefined,
  }));

  return (
    // display:contents - same fix as Figure.tsx, see the :host comment in
    // FigureGrid.css: the lightbox below is a sibling of
    // .met-figure-grid, not a descendant of it, so custom properties
    // scoped only to .met-figure-grid never reached it.
    <div style={gridStyle}>
      <div className={className}>
        {isCaptionTop && captionBlock}
        <ul className="met-figure-grid__items" part="items">
          {images.map((img, i) => (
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
