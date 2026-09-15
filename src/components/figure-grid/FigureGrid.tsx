import type { CSSProperties } from "react";
import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
} from "react";
import { figureGridDefaults } from "../../config/builtInConfig";
import { isPositive, makeVarSetter } from "../../shared/cssVars";
import { FIGURE_REQUEST_OPEN_EVENT } from "../../shared/figureEvents";
import type { FrameProps } from "../../shared/frameProps";
import { buildFrameStyleVars } from "../../shared/frameStyleVars";
import { dispatchHostEvent } from "../../shared/hostEvents";
import type { JustifiedBox } from "../../shared/justifiedLayout";
import { Lightbox } from "../../shared/Lightbox";
import { addKnownModifier, parseModifiers } from "../../shared/modifiers";
import type { CaptionStyle } from "../../shared/RichCaption";
import { RichCaption } from "../../shared/RichCaption";
import {
  resolveFigureAlt,
  warnIfMissingFigureAltText,
} from "../../shared/resolveFigureAlt";
import { resolveFigureLightboxCaption } from "../../shared/resolveFigureLightboxCaption";
import { useAttributionHtml } from "../../shared/useAttributionHtml";
import { mightContainMath, useCaptionHtml } from "../../shared/useCaptionHtml";
import type { AnimationStyle } from "../../shared/useEntranceAnimation";
import { useEntranceAnimation } from "../../shared/useEntranceAnimation";
import { useFigureChildren } from "../../shared/useFigureChildren";
import { useImageLoadStatus } from "../../shared/useImageLoadStatus";
import { useJustifiedLayout } from "../../shared/useJustifiedLayout";
import { useLightboxState } from "../../shared/useLightboxState";
import { useMathPreload } from "../../shared/useMathPreload";
import {
  type InheritableFigureDefaults,
  parseFigureDefaults,
} from "./figureDefaults.schema";
import { parseFigureSpecs } from "./figureSpec.schema";

// justified layout's own row-packing math needs a real pixel gap - the
// rest of this component's spacing comes from --met-figure-gap (a CSS
// custom property, in rem, author-configurable indirectly via root
// font-size), which JS can't read without an extra getComputedStyle
// round-trip. This is a deliberate, documented approximation of that
// token's own default (0.65rem ≈ 10.4px) rather than a precise reflection
// of it - applied consistently as this mode's own actual rendered gap
// (an inline style, not the CSS custom property) so the math and the
// real rendered result always agree with each other, even if not
// exactly with grid/row mode's own gap.
const JUSTIFIED_GAP_PX = 10;
// `targetRowHeight`'s own built-in default - deliberately the same
// numeric value as `--met-grid-row-height`'s CSS default (FigureGrid.css,
// `rowHeight`'s own fallback for "row" mode) purely because 220px happens
// to be a reasonable default row height for both, not because the two
// props are related - `targetRowHeight` (justified layout's solved-for
// target) and `rowHeight` (row layout's fixed, unsolved height) are
// otherwise fully independent, each meaningful only in its own layout.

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

const figureSpecIds = new WeakMap<FigureSpec, number>();
let nextFigureSpecId = 1;

function figureSpecKey(spec: FigureSpec): number {
  const existing = figureSpecIds.get(spec);
  if (existing !== undefined) return existing;
  const created = nextFigureSpecId++;
  figureSpecIds.set(spec, created);
  return created;
}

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
  captionAlign?: "left" | "center" | "right";
  captionStyle?: CaptionStyle;
  /** Overrides this image's gallery-lightbox caption. `"false"` hides it entirely. */
  lightboxCaption?: string;
  /** Hides this image's gallery-lightbox caption entirely. */
  hideLightboxCaption?: boolean;
  /** Shows the image's gallery-lightbox caption when it would otherwise use the default-hidden behavior. */
  showLightboxCaption?: boolean;
  /** Per-image participation in the shared gallery. Defaults to the grid setting. */
  lightbox?: boolean;
  /** Per-image zoom support. Defaults to the grid setting. */
  zoomable?: boolean;
  /** Per-image maximum zoom multiplier. */
  maxZoom?: number;
  /** Where this image originates from — see Figure's own `source` prop. */
  source?: string;
  /** Who to credit for this image — see Figure's own `credit` prop. */
  credit?: string;
  /** This image's usage license — see Figure's own `license` prop. */
  license?: string;
};

/**
 * A `FigureSpec`'s aspect ratio for `layout="justified"` -
 * `intrinsicWidth`/`intrinsicHeight` (its real, authored-for-this-purpose
 * source), else `width`/`height` (already meant as this item's own
 * rendered box, a reasonable stand-in when neither intrinsic dimension
 * was given), else `NaN` - `shared/justifiedLayout.ts`'s own algorithm
 * already treats a non-finite ratio as "unknown," falling back to a
 * plain square there rather than needing that same fallback duplicated
 * here too.
 */
function figureSpecRatio(spec: FigureSpec): number {
  if (spec.intrinsicWidth && spec.intrinsicHeight) {
    return spec.intrinsicWidth / spec.intrinsicHeight;
  }
  if (spec.width && spec.height) {
    return spec.width / spec.height;
  }
  return Number.NaN;
}

export type FigureGridProps = FrameProps & {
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
  /** Preferred maximum columns, or `"auto"` to derive them from `minItemWidth`. */
  columns?: number | "auto";
  /** Minimum grid item width in px before the grid reduces its column count. */
  minItemWidth?: number;
  /**
   * `"grid"` (default): responsive preferred/automatic columns. `"row"`: every image in a
   * row shares one common height, widths follow each image's own aspect
   * ratio - a single row, no wrapping. `"justified"`: like `"row"`, but
   * a real justified-gallery algorithm packs images into as many full-
   * width rows as needed (Flickr-style) - see `shared/justifiedLayout.ts`.
   * @default "grid"
   */
  layout?: "grid" | "row" | "justified";
  /** Shared row height in px. Only meaningful when `layout="row"` - see `targetRowHeight` for `layout="justified"`. */
  rowHeight?: number; // px
  /**
   * The justified-gallery row-packing algorithm's target row height, in
   * px - rows are solved to land as close to this as each row's own
   * image aspect ratios allow (see `shared/justifiedLayout.ts`). Only
   * meaningful when `layout="justified"`; distinct from `rowHeight`,
   * which is `layout="row"`'s own fixed (never solved-for) height.
   * @default 220
   */
  targetRowHeight?: number; // px
};

function GridItem({
  img,
  index,
  isLightbox,
  loadAnimation,
  justifiedBox,
  onOpen,
}: {
  img: FigureSpec;
  index: number;
  isLightbox: boolean;
  loadAnimation: AnimationStyle;
  /** `layout="justified"`'s own computed box for this item - see FigureGrid.tsx's own justifiedRatios/justifiedBoxes. Takes full precedence over `img.width`/`img.height` when present. */
  justifiedBox?: JustifiedBox;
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
    // height-override fallback ratio figureSpecRatio() uses instead).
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
  }

  const resolvedAlt = resolveFigureAlt(img);
  warnIfMissingFigureAltText("<met-figure-grid> images[] entry", img);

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
        alt={resolvedAlt}
        width={img.intrinsicWidth}
        height={img.intrinsicHeight}
        fetchPriority={img.fetchPriority}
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
      style={justifiedBox ? { width: justifiedBox.width } : undefined}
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
            aria-label={`View larger: ${resolvedAlt || `image ${index + 1}`}`}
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
  figureDefaults,
  title,
  caption,
  captionAlign,
  captionStyle = "default",
  captionPosition,
  captionMinWidth,
  width,
  columns,
  minItemWidth,
  layout = "grid",
  rowHeight,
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
    closeImmediately,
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
  const figureChildren = useFigureChildren(container, validFigureDefaults);
  const hasSlottedChildren = figureChildren.length > 0;

  const galleryChildren = useMemo(
    () =>
      hasSlottedChildren
        ? figureChildren.filter((child) => child.descriptor?.lightbox === true)
        : [],
    [hasSlottedChildren, figureChildren],
  );
  const galleryImages = useMemo(
    () =>
      !hasSlottedChildren
        ? validImages.filter((image) => image.lightbox ?? isLightbox)
        : [],
    [hasSlottedChildren, validImages, isLightbox],
  );
  const count = hasSlottedChildren
    ? galleryChildren.length
    : galleryImages.length;
  const galleryIdentities: readonly object[] = useMemo(
    () =>
      hasSlottedChildren
        ? galleryChildren.map((child) => child.element)
        : galleryImages,
    [hasSlottedChildren, galleryChildren, galleryImages],
  );
  const activeGalleryIdentityRef = useRef<object | undefined>(undefined);

  const openGallery = useCallback(
    (index: number, trigger: HTMLElement) => {
      activeGalleryIdentityRef.current = galleryIdentities[index];
      lastTriggerRef.current = trigger;
      open(index);
    },
    [galleryIdentities, open],
  );

  const navigateGallery = useCallback(
    (requestedIndex: number) => {
      if (count === 0) return;
      const next = ((requestedIndex % count) + count) % count;
      activeGalleryIdentityRef.current = galleryIdentities[next];
      goTo(next, count);
    },
    [count, galleryIdentities, goTo],
  );

  // Membership can change while the modal is open. Preserve the active
  // item by identity across reordering; if it disappeared, select the
  // nearest surviving index, or close synchronously when none remain.
  useLayoutEffect(() => {
    if (!isOpen || galleryIndex === null) return;
    const activeIdentity = activeGalleryIdentityRef.current;
    const preservedIndex = activeIdentity
      ? galleryIdentities.indexOf(activeIdentity)
      : -1;
    if (preservedIndex >= 0) {
      if (preservedIndex !== galleryIndex) goTo(preservedIndex, count);
      return;
    }
    if (count === 0) {
      closeImmediately();
      return;
    }
    const neighborIndex = Math.min(galleryIndex, count - 1);
    activeGalleryIdentityRef.current = galleryIdentities[neighborIndex];
    goTo(neighborIndex, count);
  }, [isOpen, galleryIndex, galleryIdentities, count, goTo, closeImmediately]);

  // layout="justified" (design.md's justified-gallery grid API cleanup) -
  // works identically across both render paths above: a slotted child's
  // ratio comes from its own already-reported FigureDescriptor (updated
  // live once its image loads and reports met-figure-metrics - see
  // useFigureChildren.ts), a legacy entry's from figureSpecRatio(). The
  // hook itself is called unconditionally (rules of hooks) regardless of
  // `layout` - harmless when unused, and keeps this component's hook
  // order stable across a `layout` prop change.
  const justifiedRatios = hasSlottedChildren
    ? figureChildren.map((c) => c.descriptor?.ratio ?? Number.NaN)
    : validImages.map(figureSpecRatio);
  const { containerRef: justifiedContainerRef, rows: justifiedRows } =
    useJustifiedLayout(
      justifiedRatios,
      targetRowHeight ?? figureGridDefaults.targetRowHeight ?? 220,
      JUSTIFIED_GAP_PX,
    );
  // Flat, original-item-order list of computed boxes (justifiedRows
  // groups them by row for CSS purposes only - see justifiedLayout.ts's
  // own "preserves item order" guarantee) - [] before the container's
  // width is first measured (useJustifiedLayout's own comment), which
  // the render below falls back to naturally (no per-item inline
  // width/height until this is populated).
  const justifiedBoxes = justifiedRows.flat();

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
      const idx = galleryChildren.findIndex((c) => c.element === target);
      if (idx === -1) return;
      e.preventDefault();
      openGallery(idx, target);
    }

    hostEl.addEventListener(FIGURE_REQUEST_OPEN_EVENT, onRequestOpen);
    return () => {
      hostEl.removeEventListener(FIGURE_REQUEST_OPEN_EVENT, onRequestOpen);
    };
  }, [container, isLightbox, galleryChildren, openGallery]);

  const className = [
    "met-figure-grid",
    ...Array.from(applied).map((m) => `met-figure-grid--${m}`),
    ...Array.from(activeHoverEffects).map((m) => `met-figure-grid--hover-${m}`),
    ...(isLightbox || (!hasSlottedChildren && galleryImages.length > 0)
      ? ["met-figure-grid--lightbox"]
      : []),
    ...(layout === "row" ? ["met-figure-grid--layout-row"] : []),
    ...(layout === "justified" ? ["met-figure-grid--layout-justified"] : []),
    ...(columns === "auto" ? ["met-figure-grid--columns-auto"] : []),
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
  setGridVar("--met-grid-justified-gap", `${JUSTIFIED_GAP_PX}px`);
  setGridVar(
    "--met-grid-min-item-width",
    `${isPositive(minItemWidth) ? minItemWidth : figureGridDefaults.minItemWidth}px`,
  );
  if (typeof columns === "number" && isPositive(columns)) {
    setGridVar("--met-grid-columns", String(Math.floor(columns)));
  }
  if (columns === "auto") setGridVar("--met-grid-columns", "auto");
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
      ? galleryImages[galleryIndex]
      : null;
  const currentLightboxCaption = resolveFigureLightboxCaption(current ?? {});
  const currentLightboxCaptionHtml = useCaptionHtml(
    currentLightboxCaption.title,
    currentLightboxCaption.body,
    currentLightboxCaption.style,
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
      as="figcaption"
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
    ? galleryChildren.map((child) => ({
        src: child.descriptor?.src ?? "",
        fullSrc: child.descriptor?.fullSrc,
        alt: child.descriptor?.alt ?? "",
        captionHtml: child.descriptor?.lightboxCaptionHtml,
        captionAlign: child.descriptor?.captionAlign,
        zoomable: child.descriptor?.zoomable,
        maxZoom: child.descriptor?.maxZoom,
      }))
    : galleryImages.map((img, i) => ({
        src: img.src,
        fullSrc: img.fullSrc,
        alt: resolveFigureAlt(img),
        captionHtml:
          i === galleryIndex ? currentLightboxCaptionHtml : undefined,
        captionAlign: img.captionAlign,
        zoomable: img.zoomable,
        maxZoom: img.maxZoom,
      }));

  const isJustified = layout === "justified";

  return (
    // display:contents - see Figure.tsx: the lightbox below is a sibling
    // of .met-figure-grid, not a descendant, so it needs these custom
    // properties applied at this level too.
    <div style={gridStyle}>
      <figure className={className}>
        {isCaptionTop && captionBlock}
        <ul
          className="met-figure-grid__items"
          part="items"
          ref={isJustified ? justifiedContainerRef : undefined}
        >
          {hasSlottedChildren
            ? figureChildren.map((child, i) => {
                // Only `width` is set explicitly for a slotted child
                // (not `height` too, unlike the legacy GridItem case
                // below) - its own aspect-ratio-driven CSS already
                // determines a matching height on its own, since that's
                // exactly the ratio this box was computed from in the
                // first place; forcing both independently risks the two
                // disagreeing by a rounding hair.
                const box = isJustified ? justifiedBoxes[i] : undefined;
                return (
                  <li
                    key={child.slotName}
                    className="met-figure-grid__item met-figure-grid__item--slotted"
                    style={box ? { width: box.width } : undefined}
                  >
                    <slot name={child.slotName} />
                  </li>
                );
              })
            : validImages.map((img, i) => {
                const galleryItemIndex = galleryImages.indexOf(img);
                const itemLightbox = galleryItemIndex !== -1;
                return (
                  <GridItem
                    key={figureSpecKey(img)}
                    img={img}
                    index={i}
                    isLightbox={itemLightbox}
                    loadAnimation={loadAnimation}
                    justifiedBox={isJustified ? justifiedBoxes[i] : undefined}
                    onOpen={(_idx, trigger) => {
                      openGallery(galleryItemIndex, trigger);
                    }}
                  />
                );
              })}
        </ul>
        {!isCaptionTop && captionBlock}
      </figure>

      <Lightbox
        classPrefix="met-figure-grid"
        images={lightboxImages}
        index={galleryIndex ?? 0}
        isOpen={isOpen}
        isClosing={isClosing}
        onClose={close}
        onNavigate={navigateGallery}
        restoreFocusRef={lastTriggerRef}
        zoomable={isZoomable}
        maxZoom={maxZoom}
      />
    </div>
  );
}
