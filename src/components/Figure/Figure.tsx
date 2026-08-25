import type { CSSProperties, KeyboardEvent } from "react";
import { useEffect, useRef } from "react";
import { isNonNegative, isPositive, makeVarSetter } from "../../shared/cssVars";
import baseStyles from "../../shared/figure-base.css?inline";
import { CloseIcon } from "../../shared/icons";
import { getKatexCss } from "../../shared/katexStyles";
import { parseModifiers } from "../../shared/modifiers";
import type { CaptionStyle } from "../../shared/RichCaption";
import { RichCaption } from "../../shared/RichCaption";
import { SHADOW_PRESETS } from "../../shared/shadowPresets";
import { mightContainMath, useCaptionHtml } from "../../shared/useCaptionHtml";
import { useDismissableOverlay } from "../../shared/useDismissableOverlay";
import type { AnimationStyle } from "../../shared/useEntranceAnimation";
import { useEntranceAnimation } from "../../shared/useEntranceAnimation";
import { useImageLoadStatus } from "../../shared/useImageLoadStatus";
import { useLightboxZoom } from "../../shared/useLightboxZoom";
import { useScrollLock } from "../../shared/useScrollLock";
import styles from "./Figure.css?inline";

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

export type FigureProps = {
  src: string;
  alt?: string;
  title?: string;
  caption?: string;
  width?: number;
  ratio?: string;
  captionAlign?: "left" | "center" | "right";
  // How the title/caption text block is visually presented - independent
  // of captionAlign (alignment) and independent of the "overlay" modifier
  // (position relative to the image). Defaults to the plain existing
  // look; nothing changes unless this is explicitly set.
  captionStyle?: CaptionStyle;
  href?: string;
  // Optional separate, higher-resolution image shown ONLY in the
  // lightbox - lets the on-page thumbnail stay a small/optimized asset
  // (fast page load) while the lightbox shows the real full-size
  // original. Only meaningful together with clickAction="lightbox"; has
  // no effect otherwise, since there's no lightbox to show it in. Falls
  // back to `src` when omitted - existing usage is unaffected.
  fullSrc?: string;

  // Static layout/visual variants - natural, fit, outline, card,
  // float-left, float-right, caption-top, side, full-bleed, overlay,
  // reveal. None of these are tied to a specific interaction.
  modifiers?: string;

  // Real design-token overrides, not just structural toggles.
  radius?: number;
  // Applies to the image/media box directly, regardless of the "card"
  // modifier - a bare figure with shadow="soft" now genuinely shows a
  // shadow, rather than the value only taking effect inside "card".
  shadow?: "none" | "soft" | "medium" | "strong";
  accentColor?: string;
  background?: string;
  // Border, independent of the "outline" modifier (which remains a
  // convenience shorthand for a sensible default). Useful specifically
  // when an image is mostly white/light and needs a visible edge that a
  // shadow alone wouldn't provide.
  borderWidth?: number; // px
  borderColor?: string; // any CSS color
  borderOpacity?: number; // 0-1, multiplies borderColor's alpha via color-mix

  // --- One prop per trigger category, each independently adjustable ---
  hoverEffect?: string;
  hoverIntensity?: number;
  hoverDuration?: number;
  loadAnimation?: AnimationStyle;
  clickAction?: "none" | "lightbox";
  // Mousewheel zoom + drag-to-pan inside the lightbox - opt-in, off by
  // default like every other interaction trigger in this component. Only
  // meaningful together with clickAction="lightbox".
  zoomPan?: boolean;
  // Only meaningful when zoomPan is true.
  maxZoom?: number;
};

const SearchIcon = () => (
  <svg
    viewBox="0 0 24 24"
    width="18"
    height="18"
    fill="none"
    stroke="currentColor"
    strokeWidth="2"
    aria-hidden="true"
  >
    <circle cx="11" cy="11" r="7" />
    <line x1="21" y1="21" x2="16.65" y2="16.65" />
  </svg>
);

export function Figure({
  src,
  alt,
  title,
  caption,
  width,
  ratio,
  captionAlign,
  captionStyle = "default",
  href,
  fullSrc,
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
}: FigureProps) {
  const applied = parseModifiers(modifiers, KNOWN_MODIFIERS, "wiki-figure");
  const activeHoverEffects = parseModifiers(
    hoverEffect,
    KNOWN_HOVER_EFFECTS,
    "wiki-figure (hover-effect)",
  );
  const isLightbox = clickAction === "lightbox";
  const isCaptionTop = applied.has("caption-top");
  const resolvedAlign =
    captionAlign ?? (applied.has("center-text") ? "center" : undefined);

  // <a href> and the lightbox's own click handler would nest two
  // interactive elements inside one another, which is invalid and
  // confusing. clickAction="lightbox" wins; href is silently dropped and
  // flagged.
  const useLink = !!href && !isLightbox;
  if (href && isLightbox) {
    console.warn(
      '<wiki-figure>: "href" is ignored when clickAction="lightbox" is set - the two are mutually exclusive interactions.',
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
  const {
    isOpen: lightboxOpen,
    isClosing: lightboxClosing,
    open: openLightbox,
    close: closeLightbox,
  } = useDismissableOverlay();
  const closeButtonRef = useRef<HTMLButtonElement>(null);
  const triggerRef = useRef<HTMLDivElement>(null);

  // useDismissableOverlay's `isOpen` already stays true through both the
  // "open" and "closing" states (only "closed" makes it false) - so this
  // alone already covers the whole open+closing span, not just the fully
  // open state. The page behind a still-visible, still-animating-out
  // lightbox shouldn't scroll either. See useScrollLock for the
  // ref-counted implementation.
  useScrollLock(lightboxOpen);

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

  // Zoom resets whenever the lightbox closes, so re-opening always starts
  // at the normal fit-to-viewport size rather than remembering wherever
  // the previous view session was left zoomed/panned to.
  useEffect(() => {
    if (!lightboxOpen) resetZoom();
  }, [lightboxOpen, resetZoom]);

  useEffect(() => {
    if (!lightboxOpen) return;
    // preventScroll: true - without it, focusing the close button triggers
    // the browser's default "scroll the focused element into view", which
    // fights with useScrollLock's position:fixed technique (a real,
    // confirmed interaction found via Playwright: focusing an
    // off-fixed-position element reset window.scrollY back toward 0 AFTER
    // useScrollLock had already restored it on close - not a scroll-lock
    // bug itself, but this focus call undoing that restoration a moment
    // later). The close button is already visible inside the fixed-
    // position lightbox regardless, so there was never anything useful
    // for the browser to scroll to reveal in the first place.
    closeButtonRef.current?.focus({ preventScroll: true });
    const onKeyDown = (e: globalThis.KeyboardEvent) => {
      if (e.key === "Escape") closeLightbox();
    };
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("keydown", onKeyDown);
      // Same preventScroll reasoning as above, in the other direction:
      // returning focus to the original trigger (which may now be far
      // from the current scroll position - the lightbox itself doesn't
      // move the page) must not yank the page to reveal it.
      triggerRef.current?.focus({ preventScroll: true });
    };
  }, [lightboxOpen, closeLightbox]);

  const entranceRef = useEntranceAnimation<HTMLElement>(loadAnimation);

  const className = [
    "dw-figure",
    ...Array.from(applied).map((m) => `dw-figure--${m}`),
    ...Array.from(activeHoverEffects).map((m) => `dw-figure--hover-${m}`),
    ...(isLightbox ? ["dw-figure--lightbox"] : []),
  ].join(" ");

  const figureStyle: CSSProperties = { display: "contents" };
  const setVar = makeVarSetter(figureStyle);
  if (isPositive(width)) setVar("--dw-figure-max-width", `${width}px`);
  setVar("--dw-figure-ratio", ratio);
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

  const resolvedAlt = alt ?? caption ?? title ?? "";

  // Rich caption pipeline: combine title+caption into one HTML string,
  // sanitize it (DOMPurify - allows links, basic formatting, inline
  // icons; strips anything that could execute script or navigate via an
  // unsafe scheme), render it as real HTML, then post-process for bare
  // URLs (auto-linkify) and LaTeX (KaTeX). This replaces separate
  // plain-text rendering and math-only auto-render with one pipeline that
  // handles links, icons, formatting, and math together, in captions
  // written by wiki authors just typing normally.
  const captionHtml = useCaptionHtml(title, caption, captionStyle);
  const captionMightNeedKatexCss = mightContainMath(
    `${title ?? ""} ${caption ?? ""}`,
  );

  const media = (
    <div
      className="dw-figure__media"
      ref={triggerRef}
      {...(isLightbox
        ? {
            role: "button" as const,
            tabIndex: 0,
            "aria-label": "View larger image",
            onClick: () => openLightbox(),
            onKeyDown: (e: KeyboardEvent) => {
              if (e.key === "Enter" || e.key === " ") {
                e.preventDefault();
                openLightbox();
              }
            },
          }
        : {})}
    >
      {imgStatus === "error" ? (
        <div className="dw-figure__error" role="alert">
          Image failed to load: {src || "(no src given)"}
        </div>
      ) : (
        <img
          ref={imgRef}
          className={`dw-figure__img${imgStatus === "loading" ? " dw-figure__img--loading" : ""}`}
          src={src}
          alt={resolvedAlt}
          // Deliberately NOT loading="lazy". Native lazy-loading on images
          // rendered into Shadow DOM by JS (rather than present in the
          // initial HTML parse) is a known category of Chromium
          // reliability issues - the browser's own scheduling heuristic
          // can fail to ever trigger the fetch for some images further
          // down a page, with no error and no visible failure beyond the
          // image just never appearing. For a wiki page with at most a
          // few dozen figures, the performance cost of loading eagerly is
          // negligible - not worth trading for images that sometimes
          // silently never load.
          decoding="async"
          onLoad={() => setImgStatus("loaded")}
          onError={() => setImgStatus("error")}
        />
      )}
      {isLightbox && imgStatus !== "error" && (
        <span className="dw-figure__zoom-hint">
          <SearchIcon />
        </span>
      )}
    </div>
  );

  const captionBlock = captionHtml && (
    <figcaption
      className={`dw-figure__caption${resolvedAlign ? ` dw-figure__caption--${resolvedAlign}` : ""}${captionStyle !== "default" ? ` dw-figure__caption--style-${captionStyle}` : ""}`}
    >
      <RichCaption html={captionHtml} className="dw-figure__text" />
    </figcaption>
  );

  return (
    // display:contents - this wrapper carries NO visual/layout meaning of
    // its own (it doesn't participate in the box model at all), it exists
    // purely so figureStyle's prop-driven custom-property overrides
    // (accentColor, hoverDuration, radius, etc.) are visible to BOTH the
    // main figure AND the lightbox below - see the :host comment in
    // Figure.css for why that split otherwise silently breaks anything
    // in the lightbox that depends on these values.
    <div style={figureStyle}>
      {captionMightNeedKatexCss && <style>{getKatexCss()}</style>}
      <style>{baseStyles}</style>
      <style>{styles}</style>
      {/* Query container for the @container rules in Figure.css (side,
          float) - deliberately its OWN wrapper, not .dw-figure itself and
          not :host. Two constraints ruled those out: (1) an element
          cannot validly query a container it establishes itself - the
          Container Queries spec resolves @container against the nearest
          ANCESTOR container, never the queried element's own - confirmed
          empirically: putting container-type directly on .dw-figure
          compiled fine but the query silently never matched, even at
          container widths well past the threshold. (2) :host is
          `display: inline` (unset) by default, and sizing containment
          doesn't apply to plain inline boxes at all - switching :host to
          `display: block` would fix that, but risks changing how
          <wiki-figure> interacts with surrounding text in the light DOM
          for anyone relying on the current inline default (particularly
          alongside the float modifier). This plain wrapper avoids both
          issues without touching either :host or the lightbox (a SIBLING
          of .dw-figure, not a descendant, so this wrapper - scoped to
          just .dw-figure - has no effect on the lightbox's own
          position:fixed viewport-relative behavior). */}
      <div className="dw-figure-container">
        <figure className={className} ref={entranceRef}>
          {isCaptionTop && captionBlock}
          {useLink ? (
            <a className="dw-figure__link" href={href}>
              {media}
            </a>
          ) : (
            media
          )}
          {!isCaptionTop && captionBlock}
        </figure>
      </div>

      {lightboxOpen && (
        <div
          className={`dw-lightbox${lightboxClosing ? " dw-lightbox--closing" : ""}`}
          role="dialog"
          aria-modal="true"
          aria-label={resolvedAlt || "Image"}
        >
          {/** biome-ignore lint/a11y/useKeyWithClickEvents: backdrop dismiss is a pointer-only convenience; Escape (handled above) and the close button already cover keyboard/AT users. */}
          {/** biome-ignore lint/a11y/noStaticElementInteractions: purely a dismiss target, not content. */}
          <div
            className="dw-lightbox-backdrop"
            onClick={() => closeLightbox()}
          />
          <button
            ref={closeButtonRef}
            type="button"
            className="dw-lightbox-icon-btn dw-figure__lightbox-close"
            onClick={() => closeLightbox()}
            aria-label="Close"
          >
            <CloseIcon />
          </button>
          <figure className="dw-figure__lightbox-figure">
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
                className="dw-figure__lightbox-img"
                style={zoomImgStyle}
                // Falls back to src when fullSrc isn't set - existing
                // usage (no fullSrc) renders exactly as before.
                src={fullSrc || src}
                alt={resolvedAlt}
              />
            </div>
            {captionHtml && (
              // The zoom-driven collapse class lives on this wrapper, NOT
              // on RichCaption's own className - RichCaption is
              // React.memo'd specifically because dangerouslySetInnerHTML
              // resets on every re-render regardless of whether the html
              // value itself changed (see the comment on RichCaption for
              // the full history). If the collapse class were part of
              // RichCaption's own className prop, toggling zoom would
              // change that prop, defeat memo, force a re-render, and
              // wipe out KaTeX's rendered math (and auto-linked URLs)
              // back to raw unprocessed text - confirmed this was
              // actually happening, not just a theoretical risk: the
              // effect that re-runs KaTeX is keyed on [html] alone, which
              // never changes when only the collapse state does, so
              // nothing would re-render the math after the reset.
              <figcaption
                className={`dw-figure__lightbox-caption dw-fill-width dw-lightbox-caption-collapsible${resolvedAlign ? ` dw-figure__lightbox-caption--${resolvedAlign}` : ""}${isZoomed ? " dw-lightbox-caption--collapsed" : ""}`}
              >
                <RichCaption html={captionHtml} as="span" />
              </figcaption>
            )}
          </figure>
        </div>
      )}
    </div>
  );
}
