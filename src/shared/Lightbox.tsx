import type { CSSProperties } from "react";
import { useEffect, useRef } from "react";
import {
  Check,
  ChevronLeft,
  ChevronRight,
  CloseIcon,
  Download,
  ZoomIn,
  ZoomOut,
} from "./icons";
import { getCachedKatexCss } from "./katexStyles";
import { LightboxPortal, withoutDisplayContents } from "./LightboxPortal";
import { RichCaption } from "./RichCaption";
import { ScrollZoomHint } from "./ScrollZoomHint";
import { useExpandableCaption } from "./useExpandableCaption";
import { useImageDownload } from "./useImageDownload";
import { DEFAULT_MAX_ZOOM, useLightboxZoom } from "./useLightboxZoom";
import { useScrollLock } from "./useScrollLock";

export type LightboxImage = {
  src: string;
  // Falls back to src when omitted - a separate, higher-resolution image
  // shown only in the lightbox, letting the on-page thumbnail stay a
  // small/optimized asset (Figure's fullSrc / GridImage's fullSrc).
  fullSrc?: string;
  alt: string;
  // Pre-resolved, sanitized rich-caption HTML (via useCaptionHtml at the
  // call site - see Figure.tsx/FigureGrid.tsx) - this component only
  // ever renders already-built HTML, it doesn't know about title/caption/
  // lightboxCaption fallback chains itself, since those differ slightly
  // between a single figure and a per-image gallery entry.
  captionHtml?: string;
  // Only Figure currently has this (its captionAlign prop carries through
  // to the lightbox caption) - FigureGrid's gallery lightbox caption has
  // never had its own alignment override, so this stays undefined there,
  // preserving that existing asymmetry rather than forcing artificial
  // parity between the two.
  captionAlign?: "left" | "center" | "right";
};

export interface LightboxProps {
  // "met-figure" | "met-figure-grid" - builds the few class names that
  // remain intentionally distinct per component (`${prefix}__lightbox-
  // figure/-img/-close/-caption/-prev/-next/-counter`) because Figure.css
  // and FigureGrid.css still define different max-width/max-height for
  // their own `__lightbox-figure` (FigureGrid reserves extra room for
  // prev/next) - keeping the selectors distinct means neither stylesheet
  // needed to change for this extraction. Every OTHER class here
  // (met-lightbox, met-lightbox-toolbar, met-lightbox-viewport, met-
  // lightbox-icon-btn, etc.) is already fully shared and unprefixed.
  classPrefix: "met-figure" | "met-figure-grid";
  portalStyleKey: string;
  portalCss: string;
  images: LightboxImage[];
  index: number;
  isOpen: boolean;
  isClosing: boolean;
  onClose: () => void;
  onNavigate: (index: number) => void;
  // The element focus should return to once the lightbox closes - Figure
  // always has one fixed trigger; FigureGrid's is whichever thumbnail
  // button was actually clicked, so it updates this ref right before
  // calling open(). Either way this component just needs a ref it can
  // call .focus() on, not the logic for choosing which element that is.
  restoreFocusRef: React.RefObject<HTMLElement | null>;
  zoomPan: boolean;
  maxZoom?: number;
  // The caller's own figureStyle/gridStyle (from
  // shared/frameStyleVars.ts's buildFrameStyleVars) - re-applied here
  // (minus display:contents) because the lightbox portals OUTSIDE the
  // element that normally carries these custom-property overrides. See
  // withoutDisplayContents's own doc comment for why display:contents
  // specifically must never reach this element.
  styleVars: CSSProperties;
}

/**
 * The single implementation of "a lightbox showing one or more images,
 * with zoom/pan, download, a collapsible caption, and - once there's
 * more than one image - prev/next navigation and a counter." Figure
 * renders this with a one-element `images` array (prev/next and the
 * counter never appear, since `images.length > 1` is never true);
 * FigureGrid's gallery is the identical component with its full image
 * list. This is what actually eliminates the ~150 lines of nearly
 * verbatim duplicated JSX and behavior (focus management, Escape/arrow
 * keys, scroll lock, zoom-reset-on-navigate) that previously existed
 * separately in Figure.tsx and FigureGrid.tsx - see PROJECT_PLAN.md §5
 * Phase 2 for the full before/after rationale.
 */
export function Lightbox({
  classPrefix,
  portalStyleKey,
  portalCss,
  images,
  index,
  isOpen,
  isClosing,
  onClose,
  onNavigate,
  restoreFocusRef,
  zoomPan,
  maxZoom,
  styleVars,
}: LightboxProps) {
  const closeButtonRef = useRef<HTMLButtonElement>(null);
  const current = images[index];
  const count = images.length;

  const {
    zoom,
    isZoomed,
    imgRef: zoomImgRef,
    viewportRef: zoomViewportRef,
    imgStyle: zoomImgStyle,
    reset: resetZoom,
    zoomIn,
    zoomOut,
  } = useLightboxZoom(zoomPan, maxZoom);
  const { state: downloadState, download } = useImageDownload();
  const {
    expanded: captionExpanded,
    toggle: toggleCaptionExpanded,
    isTruncated: captionIsTruncated,
    contentRef: captionContentRef,
  } = useExpandableCaption(current?.captionHtml ?? "");

  // Scroll stays locked through the whole close ANIMATION too, not just
  // while fully open - see useScrollLock's own comment for why `isOpen`
  // (not `isOpen && !isClosing`) is the correct thing to pass here.
  useScrollLock(isOpen);

  // Zoom resets whenever the lightbox closes OR the shown index changes
  // for any reason (opening, prev/next, arrow keys) - staying zoomed in
  // while flipping to a different image would be confusing, since the
  // zoomed-in region only ever meant something relative to the PREVIOUS
  // image. One effect keyed on `index` covers open/navigate/close
  // uniformly rather than needing a separate resetZoom() call at every
  // call site that can change it.
  useEffect(() => {
    if (!isOpen) resetZoom();
  }, [isOpen, resetZoom]);
  // biome-ignore lint/correctness/useExhaustiveDependencies: index is an intentional trigger dependency, not read inside the effect body - resetZoom() should re-run every time it changes for ANY reason (open, navigate), which is exactly what this dependency achieves.
  useEffect(() => {
    if (isOpen) resetZoom();
  }, [index, isOpen, resetZoom]);

  useEffect(() => {
    if (!isOpen) return;
    // preventScroll:true - without it, focusing the close button triggers
    // the browser's default "scroll the focused element into view",
    // which fights with useScrollLock's position:fixed technique - a
    // real, confirmed interaction (see useScrollLock's own history).
    closeButtonRef.current?.focus({ preventScroll: true });
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
      if (count > 1) {
        if (e.key === "ArrowLeft") onNavigate((index - 1 + count) % count);
        if (e.key === "ArrowRight") onNavigate((index + 1) % count);
      }
    };
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("keydown", onKeyDown);
      restoreFocusRef.current?.focus({ preventScroll: true });
    };
  }, [isOpen, index, count, onClose, onNavigate, restoreFocusRef]);

  if (!isOpen || !current) return null;

  return (
    <LightboxPortal
      styleKey={portalStyleKey}
      // getCachedKatexCss() only ever returns non-empty in KaTeX mode
      // (build.config.yaml's math.font: null) - loadKatexCss() is never
      // called at all when MathJax is configured, so this is already a
      // correct no-op there. No MathJax equivalent belongs here: its CSS
      // reaches this portaled content for free, via a real <style> tag
      // MathJax itself inserts into document.head as an ordinary part of
      // typesetting - see mathjax/engine.ts and RichCaption.tsx's own
      // comments on addStyleSheet().
      css={portalCss + getCachedKatexCss()}
    >
      <div
        className={`met-lightbox${isClosing ? " met-lightbox--closing" : ""}`}
        role="dialog"
        aria-modal="true"
        aria-label={current.alt || "Image"}
        style={withoutDisplayContents(styleVars)}
      >
        {/** biome-ignore lint/a11y/useKeyWithClickEvents: backdrop dismiss is a pointer-only convenience; Escape (handled above) and the close button already cover keyboard/AT users. */}
        {/** biome-ignore lint/a11y/noStaticElementInteractions: purely a dismiss target, not content. */}
        <div className="met-lightbox-backdrop" onClick={onClose} />

        {count > 1 && (
          <>
            <button
              type="button"
              className={`met-lightbox-icon-btn ${classPrefix}__lightbox-prev`}
              onClick={() => onNavigate((index - 1 + count) % count)}
              aria-label="Previous image"
            >
              <ChevronLeft size={22} strokeWidth={2} aria-hidden="true" />
            </button>
            <button
              type="button"
              className={`met-lightbox-icon-btn ${classPrefix}__lightbox-next`}
              onClick={() => onNavigate((index + 1) % count)}
              aria-label="Next image"
            >
              <ChevronRight size={22} strokeWidth={2} aria-hidden="true" />
            </button>
          </>
        )}

        <figure className={`${classPrefix}__lightbox-figure`}>
          <div className="met-lightbox-toolbar">
            <div className="met-lightbox-toolbar-group">
              <button
                type="button"
                className="met-lightbox-icon-btn met-lightbox-download"
                onClick={() => download(current.fullSrc || current.src)}
                aria-label="Download image"
              >
                {downloadState === "done" ? (
                  <Check
                    key="done"
                    className="met-lightbox-download-icon"
                    size={18}
                    strokeWidth={2}
                    aria-hidden="true"
                  />
                ) : (
                  <Download size={18} strokeWidth={2} aria-hidden="true" />
                )}
              </button>
              {zoomPan && (
                <>
                  <button
                    type="button"
                    className="met-lightbox-icon-btn"
                    onClick={zoomOut}
                    disabled={zoom <= 1}
                    aria-label="Zoom out"
                  >
                    <ZoomOut size={18} strokeWidth={2} aria-hidden="true" />
                  </button>
                  <button
                    type="button"
                    className="met-lightbox-icon-btn"
                    onClick={zoomIn}
                    disabled={zoom >= (maxZoom ?? DEFAULT_MAX_ZOOM)}
                    aria-label="Zoom in"
                  >
                    <ZoomIn size={18} strokeWidth={2} aria-hidden="true" />
                  </button>
                </>
              )}
            </div>
            <div className="met-lightbox-toolbar-group">
              <button
                ref={closeButtonRef}
                type="button"
                className={`met-lightbox-icon-btn ${classPrefix}__lightbox-close`}
                onClick={onClose}
                aria-label="Close"
              >
                <CloseIcon size={18} strokeWidth={2} aria-hidden="true" />
              </button>
            </div>
          </div>
          <div
            className={`met-lightbox-viewport${isZoomed ? " met-lightbox-viewport--zoomed" : zoomPan ? " met-lightbox-viewport--zoom-enabled" : ""}`}
            ref={zoomViewportRef}
          >
            <img
              ref={zoomImgRef}
              className={`${classPrefix}__lightbox-img`}
              style={zoomImgStyle}
              src={current.fullSrc || current.src}
              alt={current.alt}
              draggable={false}
            />
          </div>
          {zoomPan && !isZoomed && <ScrollZoomHint />}
          {current.captionHtml && (
            <figcaption
              className={`${classPrefix}__lightbox-caption met-fill-width met-lightbox-caption-collapsible${current.captionAlign ? ` ${classPrefix}__lightbox-caption--${current.captionAlign}` : ""}`}
            >
              <div
                ref={captionContentRef}
                className={`met-lightbox-caption-body${!captionExpanded ? " met-lightbox-caption-body--preview" : ""}`}
              >
                <RichCaption html={current.captionHtml} as="span" />
              </div>
              {captionIsTruncated && (
                <button
                  type="button"
                  className="met-lightbox-caption-toggle"
                  onClick={toggleCaptionExpanded}
                >
                  {captionExpanded ? "Show less" : "Show more"}
                </button>
              )}
            </figcaption>
          )}
          {count > 1 && (
            <div className={`${classPrefix}__lightbox-counter`}>
              {index + 1} / {count}
            </div>
          )}
        </figure>
      </div>
    </LightboxPortal>
  );
}
