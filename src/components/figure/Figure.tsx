import { useEffect, useRef, useState } from "react";
import { makeVarSetter } from "../../shared/cssVars";
import type { FrameProps } from "../../shared/frameProps";
import { buildFrameStyleVars } from "../../shared/frameStyleVars";
import { dispatchHostEvent } from "../../shared/hostEvents";
import { Search } from "../../shared/icons";
import { looksLikeSvgDefaultObjectSize } from "../../shared/imageIntrinsicSize";
import { Lightbox } from "../../shared/Lightbox";
import { addKnownModifier, parseModifiers } from "../../shared/modifiers";
import { RichCaption } from "../../shared/RichCaption";
import { useAttributionHtml } from "../../shared/useAttributionHtml";
import { mightContainMath, useCaptionHtml } from "../../shared/useCaptionHtml";
import { useEntranceAnimation } from "../../shared/useEntranceAnimation";
import { useImageLoadStatus } from "../../shared/useImageLoadStatus";
import { useLightboxState } from "../../shared/useLightboxState";
import { useMathPreload } from "../../shared/useMathPreload";

// Pure layout/style modifiers ONLY - static, not tied to any interaction.
// Hover-triggered effects live in hoverEffect. Click behavior lives in
// clickAction. Load/scroll behavior lives in loadAnimation. Each trigger
// category is its own prop - see FigureProps below for the reasoning.
const KNOWN_MODIFIERS = [
  "natural",
  "fit",
  "outline", // shorthand for a subtle default border - see borderWidth/borderColor/borderOpacity for fine control
  "overlay",
  "reveal",
  "card", // modern: subtle border, soft shadow, tight padding
  "frame", // traditional: generous mat padding, hairline border, square corners - a picture-frame look, distinct from card
  "quiet", // the opposite of both: zero chrome anywhere, blends into surrounding text, overrides shadow/border props
  "float-left",
  "float-right",
  "center-text", // kept for backwards compatibility - prefer caption-align="center"
  "caption-top",
  "side",
  "full-bleed",
] as const;

// Hover-triggered visual effects - independent of each other, combine any
// number: hover-effect="zoom lift"
const KNOWN_HOVER_EFFECTS = [
  "zoom",
  "lift",
  "glow",
  "brighten",
  "desaturate",
] as const;

export type FigureProps = FrameProps & {
  /** Image URL — any format the browser supports (PNG, JPEG, SVG, WebP, AVIF, `data:` URIs, ...). */
  src: string;
  /** Accessible alt text. Falls back to `caption`, then `title`, if omitted. */
  alt?: string;
  /** Short label, e.g. `"Figure 1"`. */
  title?: string;
  /** The description. May contain HTML — see the "Rich captions" docs page. */
  caption?: string;
  /** Max width in px. */
  width?: number;
  /** CSS `aspect-ratio`, e.g. `"16/9"`, `"4/3"`. */
  ratio?: string;
  /**
   * Separate caption text shown ONLY in the lightbox, overriding the
   * normal caption there. Falls back to the regular title/caption when
   * omitted. Set to the literal string `"false"` to hide the lightbox
   * caption entirely (or use `hideLightboxCaption` instead).
   */
  lightboxCaption?: string;
  /**
   * Hides the lightbox caption entirely. Most lightbox usage repeats an
   * already-long on-page caption over the zoomed image less often than
   * not, hence the default; `showLightboxCaption` opts back in, and an
   * explicit `false` here always wins over that.
   * @default true
   */
  hideLightboxCaption?: boolean;
  /**
   * Opts back into showing the lightbox caption (`<met-figure
   * show-lightbox-caption lightbox>`).
   * @default false
   */
  showLightboxCaption?: boolean;
  /** Wraps the image in a link. Ignored if `lightbox` is also set. */
  href?: string;
  /**
   * Separate, higher-resolution image shown ONLY in the lightbox; the
   * on-page thumbnail keeps using `src`. Falls back to `src` when omitted.
   */
  fullSrc?: string;
  /**
   * Standard HTML `srcset` — a comma-separated list of image candidates
   * with a width (`"a.jpg 480w, b.jpg 900w"`) or pixel-density
   * (`"a.jpg 1x, b.jpg 2x"`) descriptor, letting the browser pick the
   * best-fitting file for the reader's actual viewport/DPR rather than
   * every visitor downloading one fixed-size image. Applies to the
   * on-page thumbnail only — the lightbox always shows `fullSrc`/`src`
   * at full resolution. `src` remains required as the fallback for
   * browsers that don't evaluate `srcset` at all.
   */
  srcset?: string;
  /**
   * Standard HTML `sizes` — tells the browser how wide the image will
   * actually render at various viewport widths (e.g.
   * `"(min-width: 640px) 600px, 100vw"`), so it can pick the right
   * `srcset` candidate without waiting for layout. Only meaningful
   * together with a width-descriptor `srcset` (the `w` form, not `x`).
   */
  sizes?: string;
  /**
   * Hints the browser's fetch scheduling priority for this image
   * (`HTMLImageElement.fetchPriority`) — `"high"` for a figure that's
   * immediately visible and important (e.g. the lead figure in a
   * case-study page), `"low"` to deprioritize one far down a long page.
   * Leave unset (`"auto"`, the default) for ordinary figures; the
   * browser's own heuristics are usually already correct.
   */
  fetchPriority?: "high" | "low" | "auto";
  /**
   * Where the imagery originates from — e.g. `"NASA GSFC"`, `"ECMWF ERA5"`.
   * Rendered as a small "Source: ..." line under the caption. May contain
   * HTML (a link), sanitized the same way as `caption`.
   */
  source?: string;
  /**
   * Who to credit — a photographer, data provider, or original author.
   * Rendered as a small "Credit: ..." line under the caption. May contain
   * HTML, sanitized the same way as `caption`.
   */
  credit?: string;
  /**
   * The usage license — e.g. `"CC BY 4.0"`, `"Public domain"`. Rendered
   * as a small "License: ..." line under the caption. May contain HTML
   * (e.g. a link to the license text), sanitized the same way as `caption`.
   */
  license?: string;

  // --- Discoverable alternatives to modifiers="..." tokens - purely
  // additive; `modifiers` keeps working unchanged (see frameProps.ts). ---

  // Legacy note: `fit`'s values were originally the literal strings
  // "natural"/"fit" (matching the modifiers tokens), renamed to real
  // object-fit vocabulary. Both legacy values are still accepted forever
  // (resolved in Figure() below) - "natural" is unchanged, "fit" is
  // deliberately re-pointed to "responsive" rather than kept as
  // "original", since cropping is never the intent either way.
  /**
   * How the image is sized within the figure: `"cover"` crops to fill
   * the figure's aspect-ratio box; `"responsive"` (default) never crops,
   * scaling to the figure's width; `"original"` renders at true pixel
   * size, centered, never enlarged.
   * @default "responsive"
   */
  fit?: "cover" | "responsive" | "original";
  /**
   * Page-flow positioning: text wraps for `"float-left"`/`"float-right"`,
   * `"side"` places image and caption side-by-side (≥640px), `"full-bleed"`
   * removes corner rounding and caption side-padding.
   */
  position?: "float-left" | "float-right" | "side" | "full-bleed";
  /**
   * `"none"` (default): caption sits below the image. `"always"`:
   * caption floats over the image. `"hover"`: caption floats over the
   * image, visible only on hover/focus.
   * @default "none"
   */
  captionOverlay?: "none" | "always" | "hover";
};

export function Figure({
  src,
  alt,
  title,
  caption,
  width,
  ratio,
  captionAlign,
  captionStyle = "default",
  captionPosition,
  lightboxCaption,
  hideLightboxCaption,
  showLightboxCaption,
  captionMinWidth,
  href,
  fullSrc,
  srcset,
  sizes,
  fetchPriority,
  source,
  credit,
  license,
  modifiers,
  fit,
  variant,
  position,
  captionOverlay,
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
}: FigureProps & {
  // The custom-element adapter injects this ShadowRoot automatically as
  // a `container` prop into every component it wraps (unconditionally,
  // regardless of the declared contract) - see
  // custom-elements/defineMetElement.ts and shared/hostEvents.ts. Kept out
  // of the exported FigureProps type deliberately, so it never shows up
  // in Storybook's auto-generated Controls table as a spurious prop.
  container?: ShadowRoot;
}) {
  // `??` falls through to the legacy prop only when the new one is
  // genuinely absent - an explicit `lightbox={false}` still wins. See
  // DEPRECATIONS.md.
  const isZoomable = zoomable ?? zoomPan ?? false;
  const applied = parseModifiers(modifiers, KNOWN_MODIFIERS, "met-figure");
  // `fit` needs its own translation (not a direct addKnownModifier call
  // like variant/position below): its values were renamed to object-fit
  // vocabulary while the underlying "natural"/"fit" modifier tokens stay
  // as published content already uses them. Cast widened to also accept
  // fit's own legacy string values ("natural"/"fit", predating the
  // rename) directly as a plain attribute - see FigureProps' own comment.
  const rawFit = fit as string | undefined;
  const explicitFitModifier = applied.has("natural") || applied.has("fit");
  if (rawFit === "responsive" || rawFit === "natural") {
    applied.add("natural");
  } else if (rawFit === "original") {
    applied.add("fit");
  } else if (rawFit === "fit") {
    // Legacy value re-pointed to "responsive" rather than "original" -
    // never crop by default, regardless of which legacy spelling is used.
    applied.add("natural");
  } else if (rawFit === undefined && !explicitFitModifier) {
    // Default is no-crop: cropping risks cutting off panel labels/data
    // in scientific figures. fit="cover" remains available explicitly.
    applied.add("natural");
  }
  if (variant) {
    addKnownModifier(
      applied,
      variant,
      KNOWN_MODIFIERS,
      "met-figure",
      "variant",
    );
  }
  if (position) {
    addKnownModifier(
      applied,
      position,
      KNOWN_MODIFIERS,
      "met-figure",
      "position",
    );
  }
  if (captionPosition === "top") applied.add("caption-top");
  if (captionOverlay === "always" || captionOverlay === "hover") {
    applied.add("overlay");
  }
  if (captionOverlay === "hover") applied.add("reveal");
  const activeHoverEffects = parseModifiers(
    hoverEffect,
    KNOWN_HOVER_EFFECTS,
    "met-figure (hover-effect)",
  );
  const isLightbox = lightbox ?? clickAction === "lightbox";
  const isCaptionTop = applied.has("caption-top");
  const resolvedAlign =
    captionAlign ?? (applied.has("center-text") ? "center" : undefined);

  // <a> and the lightbox's own click handler can't nest two interactive
  // elements; lightbox wins and href is dropped (with a warning).
  const useLink = !!href && !isLightbox;
  if (href && isLightbox) {
    console.warn(
      '<met-figure>: "href" is ignored when the lightbox is enabled (lightbox prop, or the legacy clickAction="lightbox") - the two are mutually exclusive interactions.',
    );
  }

  // A missing/empty src is a routine authoring mistake (a blank attribute,
  // a namespace typo in a DokuWiki media path) - detecting it immediately
  // means the error state shows right away instead of only after the
  // browser gives up waiting on a request that was never going anywhere.
  const {
    status: imgStatus,
    setStatus: setImgStatus,
    imgRef,
  } = useImageLoadStatus(src);

  // fit="original" respects a raster image's true pixel resolution, but
  // a viewBox-only SVG (no width/height on its root) has no intrinsic
  // pixel size at all - the browser's CSS/SVG "default object size"
  // fallback (a fixed 300x150, letterboxed to the SVG's aspect ratio)
  // applies instead, ignoring the width prop entirely. Detected once the
  // image loads (the only way to tell "has a real size" from "browser
  // guessed one") and falls back to fit="responsive" behavior instead.
  const [imgHasNoIntrinsicSize, setImgHasNoIntrinsicSize] = useState(false);
  useEffect(() => {
    if (fit !== "original" || imgStatus !== "loaded" || !imgRef.current) {
      setImgHasNoIntrinsicSize(false);
      return;
    }
    setImgHasNoIntrinsicSize(
      looksLikeSvgDefaultObjectSize(
        imgRef.current.naturalWidth,
        imgRef.current.naturalHeight,
      ),
    );
  }, [fit, imgStatus, imgRef]);

  // A CSS width:100% alone doesn't escape .met-figure's own
  // width:fit-content circularity - a percentage on a descendant of an
  // indeterminate-size ancestor resolves as auto, falling back to the
  // image's bogus fallback naturalWidth. Only an explicit pixel width
  // breaks that. Measured from .met-figure-container, the one ancestor
  // with a genuinely definite width (fills its parent up to
  // --met-figure-max-width, independent of its children's content).
  useEffect(() => {
    if (!imgHasNoIntrinsicSize) return;
    const img = imgRef.current;
    const container = img?.closest<HTMLElement>(".met-figure-container");
    if (!img || !container) return;

    const observer = new ResizeObserver((entries) => {
      const entry = entries[0];
      if (!entry) return;
      const width =
        entry.borderBoxSize?.[0]?.inlineSize ?? entry.contentRect.width;
      if (width > 0) img.style.width = `${width}px`;
    });
    observer.observe(container);
    return () => {
      observer.disconnect();
      img.style.width = "";
    };
  }, [imgHasNoIntrinsicSize, imgRef]);

  const { index, isOpen, isClosing, open, close, goTo } = useLightboxState(
    (i) => dispatchHostEvent(container, "met-figure-open", { index: i }),
    (i) => dispatchHostEvent(container, "met-figure-close", { index: i }),
  );
  const triggerRef = useRef<HTMLElement>(null);

  const entranceRef = useEntranceAnimation<HTMLElement>(loadAnimation);

  const className = [
    "met-figure",
    ...Array.from(applied).map((m) => `met-figure--${m}`),
    ...Array.from(activeHoverEffects).map((m) => `met-figure--hover-${m}`),
    ...(isLightbox ? ["met-figure--lightbox"] : []),
    // Gives the figure a minimum reading width when a caption is present
    // (see Figure.css). Checked here rather than via captionHtml (computed
    // later) to avoid reordering.
    ...(title || caption || source || credit || license
      ? ["met-figure--has-caption"]
      : []),
  ].join(" ");

  // Shared styling tokens - see shared/frameStyleVars.ts (also used by
  // FigureGrid). `ratio` is Figure-only, applied separately below.
  const figureStyle = buildFrameStyleVars({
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
  makeVarSetter(figureStyle)("--met-figure-ratio", ratio);

  const resolvedAlt = alt ?? caption ?? title ?? "";

  // Combines title+caption into sanitized HTML, then post-processes for
  // auto-linked URLs and math - see shared/RichCaption.tsx.
  const captionHtml = useCaptionHtml(title, caption, captionStyle);
  const captionMightNeedMath = mightContainMath(
    `${title ?? ""} ${caption ?? ""} ${lightboxCaption ?? ""}`,
  );
  useMathPreload(captionMightNeedMath);

  // lightboxCaption="false" or hideLightboxCaption=true always hides it;
  // otherwise it's shown only when explicitly opted back in (see the
  // hideLightboxCaption/showLightboxCaption prop docs above).
  const lightboxDisabled =
    lightboxCaption === "false" ||
    hideLightboxCaption === true ||
    !(hideLightboxCaption === false || showLightboxCaption === true);
  const lightboxCaptionHtml = useCaptionHtml(
    lightboxDisabled ? "" : title,
    lightboxDisabled ? "" : (lightboxCaption ?? caption),
    captionStyle,
  );
  const attributionHtml = useAttributionHtml(source, credit, license);

  const mediaContent = (
    <>
      {imgStatus === "error" ? (
        <div className="met-figure__error" role="alert">
          Image failed to load: {src || "(no src given)"}
        </div>
      ) : (
        <img
          ref={imgRef}
          className={`met-figure__img${imgStatus === "loading" ? " met-figure__img--loading" : ""}${imgHasNoIntrinsicSize ? " met-figure__img--fill-intrinsic" : ""}`}
          part="image"
          src={src}
          srcSet={srcset}
          sizes={sizes}
          fetchPriority={fetchPriority}
          alt={resolvedAlt}
          // Deliberately not loading="lazy" - unreliable inside a Shadow DOM.
          decoding="async"
          onLoad={() => setImgStatus("loaded")}
          onError={() => setImgStatus("error")}
        />
      )}
      {isLightbox && imgStatus !== "error" && (
        <span className="met-figure__zoom-hint">
          <Search size={18} strokeWidth={2} aria-hidden="true" />
        </span>
      )}
    </>
  );

  // A real <button> when lightbox-interactive - natively focusable and
  // keyboard-operable, correctly announced by assistive tech, rather than
  // a hand-rolled `<div role="button">`. A plain <div> otherwise, since a
  // button implies an action that isn't there.
  const media = isLightbox ? (
    <button
      type="button"
      className="met-figure__media"
      part="media"
      ref={triggerRef as React.RefObject<HTMLButtonElement | null>}
      aria-label="View larger image"
      onClick={() => open(0)}
    >
      {mediaContent}
    </button>
  ) : (
    <div
      className="met-figure__media"
      part="media"
      ref={triggerRef as React.RefObject<HTMLDivElement | null>}
    >
      {mediaContent}
    </div>
  );

  const captionBlock = (captionHtml || attributionHtml) && (
    <figcaption
      className={`met-figure__caption${resolvedAlign ? ` met-figure__caption--${resolvedAlign}` : ""}${captionStyle !== "default" ? ` met-figure__caption--style-${captionStyle}` : ""}`}
      part="caption"
    >
      {captionHtml && (
        <RichCaption html={captionHtml} className="met-figure__text" />
      )}
      {attributionHtml && (
        <RichCaption
          html={attributionHtml}
          as="div"
          className="met-figure__attribution"
        />
      )}
    </figcaption>
  );

  return (
    // display:contents - purely so figureStyle's custom-property
    // overrides reach both the figure and the lightbox below it (a
    // sibling, not a descendant). See Figure.css's :host rule.
    <div style={figureStyle}>
      {/* The @container query root for side/float layouts (Figure.css) -
          deliberately its own wrapper, not .met-figure or :host. */}
      <div className="met-figure-container">
        <figure className={className} ref={entranceRef}>
          {isCaptionTop && captionBlock}
          {useLink ? (
            <a className="met-figure__link" href={href}>
              {media}
            </a>
          ) : (
            media
          )}
          {!isCaptionTop && captionBlock}
        </figure>
      </div>

      <Lightbox
        classPrefix="met-figure"
        images={[
          {
            src,
            fullSrc,
            alt: resolvedAlt,
            captionHtml: lightboxCaptionHtml,
            captionAlign: resolvedAlign,
          },
        ]}
        index={index ?? 0}
        isOpen={isOpen}
        isClosing={isClosing}
        onClose={close}
        onNavigate={(i) => goTo(i, 1)}
        restoreFocusRef={triggerRef}
        zoomable={isZoomable}
        maxZoom={maxZoom}
      />
    </div>
  );
}
