import { useCallback, useEffect, useRef, useState } from "react";
import {
  Check,
  ChevronLeft,
  ChevronRight,
  CloseIcon,
  Download,
  Mouse,
  ZoomIn,
  ZoomOut,
} from "./icons/react";
import { RichCaption } from "./RichCaption";
import { useExpandableCaption } from "./useExpandableCaption";
import { useImageDownload } from "./useImageDownload";
import { useLightboxCaptionHeight } from "./useLightboxCaptionHeight";
import { useLightboxCaptionWidth } from "./useLightboxCaptionWidth";
import { useLightboxSwipe } from "./useLightboxSwipe";
import { DEFAULT_MAX_ZOOM, useLightboxZoom } from "./useLightboxZoom";
import { useScrollLock } from "./useScrollLock";

// Distance one arrow-key press pans a zoomed image, in on-screen pixels -
// see the keyboard-pan branch of this file's own onKeyDown for why this
// exists (WCAG 2.2 SC 2.5.7). Large enough to feel responsive without a
// long key-repeat, small enough not to overshoot past what a reader
// meant to inspect.
const PAN_STEP_PX = 40;

type LightboxImage = {
  src: string;
  /** Higher-resolution image shown only in the lightbox. Falls back to `src`. */
  fullSrc?: string;
  alt: string;
  /**
   * Pre-resolved, sanitized caption HTML (built via `useCaptionHtml` at
   * the call site) - this component only renders already-built HTML, it
   * doesn't know about the title/caption/lightboxCaption fallback chain.
   */
  captionHtml?: string;
  /** The image's own label (Figure's `badge`), shown above the caption. */
  badge?: string;
  /** Figure-only: FigureGrid's gallery caption has no alignment override. */
  captionAlign?: "left" | "center" | "right" | "justify";
  /** Figure-only: FigureGrid's gallery caption has no text-wrap override. */
  captionTextWrap?: "wrap" | "balance" | "pretty" | "stable" | "nowrap";
  captionJustify?: "responsive" | "always";
  /** Per-image override for the gallery's own `zoomable`/`maxZoom` props - FigureGrid's legacy `images[]`/slotted children can each set their own (see FigureGrid.tsx). Falls back to the gallery-level prop when unset - Figure's own single-image usage never sets this, relying entirely on that fallback. */
  zoomable?: boolean;
  maxZoom?: number;
};

export interface LightboxProps {
  /**
   * Builds the handful of class names that stay distinct per component
   * (`${prefix}__lightbox-stage/-img/-close/-caption/-prev/-next/-counter`)
   * since Figure.css and FigureGrid.css each size their own stage
   * slightly differently. Every other class here is fully shared.
   */
  classPrefix: "met-figure" | "met-figure-grid";
  images: LightboxImage[];
  index: number;
  isOpen: boolean;
  isClosing: boolean;
  onClose: () => void;
  onNavigate: (index: number) => void;
  /**
   * Element to refocus once the lightbox closes. Kept as an explicit
   * manual restore rather than relying on `showModal()`'s native
   * focus-restore behavior, which does not fire for a `<dialog>` hosted
   * inside an open Shadow DOM (confirmed empirically in Chromium).
   */
  restoreFocusRef: React.RefObject<HTMLElement | null>;
  zoomable: boolean;
  maxZoom?: number;
}

/**
 * The one lightbox implementation for both Figure (a single-image array,
 * so prev/next/counter never render) and FigureGrid's gallery (its full
 * image list) - this is what avoids duplicating focus management,
 * Escape/arrow-key handling, scroll lock, and zoom-reset-on-navigate
 * across both components.
 *
 * Renders a native `<dialog>` directly inside the custom element's own
 * Shadow DOM, shown via `.showModal()`. Top-layer promotion resolves a
 * `position: fixed` box against the true viewport regardless of any
 * ancestor's `transform`/`filter`/`contain`, so this needs no portal to
 * `document.body` - it inherits design tokens and adopted stylesheets
 * like any other shadow-root descendant.
 *
 * Two things a native modal dialog does NOT give for free, confirmed
 * empirically rather than assumed:
 * - `useScrollLock` - a real `<dialog>` doesn't prevent the rest of the
 *   page from scroll-chaining via wheel/keyboard on its own; only
 *   `useScrollLock`'s `position: fixed` body technique does.
 * - Explicit focus management - native autofocus targets the first
 *   focusable descendant in DOM order (the prev/next button here, not the
 *   close button this project focuses first), so both initial and
 *   restore focus are handled explicitly below.
 */
export function Lightbox({
  classPrefix,
  images,
  index,
  isOpen,
  isClosing,
  onClose,
  onNavigate,
  restoreFocusRef,
  zoomable,
  maxZoom,
}: LightboxProps) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const closeButtonRef = useRef<HTMLButtonElement>(null);
  const current = images[index];
  const count = images.length;
  const hasCaption = Boolean(current?.captionHtml || current?.badge);
  // A per-image override wins over the gallery-level prop when set -
  // FigureGrid's legacy images[]/slotted children can each resolve their
  // own zoomable/maxZoom (see FigureGrid.tsx); Figure's own single-image
  // usage never sets this per-image field, so it always falls through to
  // its existing gallery-level zoomable/maxZoom exactly as before.
  const effectiveZoomable = current?.zoomable ?? zoomable;
  const effectiveMaxZoom = current?.maxZoom ?? maxZoom;

  const {
    zoom,
    isZoomed,
    imgRef: zoomImgRef,
    viewportRef: zoomViewportRef,
    reset: resetZoom,
    zoomIn,
    zoomOut,
    panByKeyboard,
    imgEl,
    viewportEl,
  } = useLightboxZoom(effectiveZoomable, effectiveMaxZoom);
  // A gallery also navigates with a horizontal swipe on touch screens.
  useLightboxSwipe(viewportEl, count > 1, isZoomed, (direction) =>
    onNavigate((index + direction + count) % count),
  );
  const { state: downloadState, download } = useImageDownload();
  const { isTruncated: captionIsTruncated, contentRef: captionContentRef } =
    useExpandableCaption(
      `${current?.badge ?? ""}${current?.captionHtml ?? ""}`,
    );
  // Shared callback ref for the caption element - both measurement hooks
  // below need it.
  const [captionEl, setCaptionEl] = useState<HTMLElement | null>(null);
  const captionRef = useCallback((node: HTMLElement | null) => {
    setCaptionEl(node);
  }, []);
  // The caption body is always the same size and always scrollable when
  // its content overflows - no expand/collapse toggle. A fade mask at the
  // bottom edge hints at more content until `captionAtScrollEnd` confirms
  // the user has reached it; a one-time animated scroll hint reinforces
  // that until `captionHintDismissed` fires on the first real scroll.
  const [captionAtScrollEnd, setCaptionAtScrollEnd] = useState(false);
  const [captionHintDismissed, setCaptionHintDismissed] = useState(false);
  const handleCaptionBodyScroll = useCallback(
    (e: React.UIEvent<HTMLDivElement>) => {
      const el = e.currentTarget;
      setCaptionAtScrollEnd(
        el.scrollTop + el.clientHeight >= el.scrollHeight - 1,
      );
      setCaptionHintDismissed(true);
    },
    [],
  );
  useLightboxCaptionWidth(imgEl, captionEl);
  useLightboxCaptionHeight(dialogRef.current, viewportEl, captionEl);

  // Locked through the close animation too, not just while fully open -
  // see useScrollLock's own comment for why isOpen (not isOpen &&
  // !isClosing) is correct here.
  useScrollLock(isOpen);

  // Guarded with dlg.open/!dlg.open since React StrictMode's dev-only
  // double-invoke would otherwise call showModal() twice (throws on an
  // already-open dialog) or close() on one never opened.
  useEffect(() => {
    const dlg = dialogRef.current;
    if (!dlg || !isOpen) return;
    if (!dlg.open) dlg.showModal();
    return () => {
      if (dlg.open) dlg.close();
    };
  }, [isOpen]);

  // Zoom resets on close - this component never unmounts across an
  // open/close cycle, so nothing else would reset it.
  useEffect(() => {
    if (!isOpen) resetZoom();
  }, [isOpen, resetZoom]);
  // biome-ignore lint/correctness/useExhaustiveDependencies: index is an intentional trigger dependency, not read in the effect body - reset should re-run on every open AND every gallery navigation.
  useEffect(() => {
    if (!isOpen) return;
    resetZoom();
    // The caption's scroll position and hint state also reset on every
    // open/navigation - the caption body DOM node persists across those
    // (this component never unmounts), so its scrollTop would otherwise
    // silently carry over from a previous viewing.
    setCaptionAtScrollEnd(false);
    setCaptionHintDismissed(false);
    const captionBodyEl = captionEl?.querySelector<HTMLElement>(
      ".met-lightbox-caption-body",
    );
    if (captionBodyEl) captionBodyEl.scrollTop = 0;
  }, [index, isOpen, resetZoom, captionEl]);

  // Focus lifecycle only - deliberately its own effect, keyed ONLY on
  // isOpen (not index/isZoomed/etc.), so it runs exactly once per
  // open/close cycle. It used to live combined with the keydown-listener
  // effect below, sharing that effect's full dependency list - meaning
  // toggling isZoomed (e.g. a keyboard user pressing Enter on "Zoom In")
  // re-ran ITS cleanup (restoreFocusRef.current.focus(), jumping focus to
  // the trigger behind the dialog) immediately followed by this effect
  // re-running (closeButtonRef.current.focus()) - focus visibly jumped
  // away from whatever the user just activated to the Close button on
  // every zoom toggle, breaking repeated keyboard zoom-in presses.
  useEffect(() => {
    if (!isOpen) return;
    // preventScroll:true avoids fighting useScrollLock's position:fixed
    // technique, which the browser's default focus-scroll would trigger.
    closeButtonRef.current?.focus({ preventScroll: true });
    return () => {
      restoreFocusRef.current?.focus({ preventScroll: true });
    };
  }, [isOpen, restoreFocusRef]);

  // Callers pass `onNavigate` as an inline closure; reading it through a
  // ref keeps the document keydown listener bound once per open/index
  // instead of once per parent render.
  const onNavigateRef = useRef(onNavigate);
  onNavigateRef.current = onNavigate;

  useEffect(() => {
    if (!isOpen) return;
    // Escape is handled by the dialog's native `cancel` event below, which
    // fires for every dismissal path a browser supports - only arrow-key
    // navigation/pan needs a manual listener.
    const onKeyDown = (e: KeyboardEvent) => {
      // While zoomed, arrow keys pan instead of navigating the gallery -
      // the WCAG 2.2 SC 2.5.7 non-dragging alternative for a gesture
      // (drag-to-pan) that otherwise has no non-pointer equivalent.
      // Direction matches drag semantics: pressing the key that points
      // toward a screen edge reveals more content from that side (the
      // same relationship as pressing Right scrolling a page's viewport
      // right, not dragging the page itself right) - the opposite sign
      // from a drag gesture's own raw pointer delta.
      if (isZoomed) {
        const step = PAN_STEP_PX;
        const panDelta: Record<string, [number, number]> = {
          ArrowLeft: [step, 0],
          ArrowRight: [-step, 0],
          ArrowUp: [0, step],
          ArrowDown: [0, -step],
        };
        const delta = panDelta[e.key];
        if (delta) {
          e.preventDefault();
          panByKeyboard(delta[0], delta[1]);
          return;
        }
      }
      if (count > 1) {
        if (e.key === "ArrowLeft")
          onNavigateRef.current((index - 1 + count) % count);
        if (e.key === "ArrowRight") onNavigateRef.current((index + 1) % count);
      }
    };
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("keydown", onKeyDown);
    };
  }, [isOpen, index, count, isZoomed, panByKeyboard]);

  if (!isOpen || !current) return null;

  return (
    // biome-ignore lint/a11y/useKeyWithClickEvents: onClick below is backdrop-dismiss, a pointer-only convenience; Escape (onCancel below) and the close button already cover keyboard/AT users.
    <dialog
      ref={dialogRef}
      className={`met-lightbox${count > 1 ? " met-lightbox--gallery" : ""}${isClosing ? " met-lightbox--closing" : ""}`}
      aria-label={current.alt || "Image"}
      part="lightbox"
      // preventDefault routes Escape through the same animated-exit path
      // (onClose -> isClosing -> timed unmount) every other dismissal
      // uses, instead of the dialog's default instant close.
      onCancel={(e) => {
        e.preventDefault();
        onClose();
      }}
      // A click that lands on the dialog's own box (not a descendant)
      // means the backdrop/padding area - anything the user actually
      // clicked on is a descendant and won't match.
      onClick={(e) => {
        if (e.target === dialogRef.current) onClose();
      }}
    >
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

      {/* A full-width row outside the stage figure below - see
          figure-base.css's .met-lightbox-toolbar: it doesn't need to
          match the image's width, only the caption does. */}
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
          {effectiveZoomable && (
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
                disabled={zoom >= (effectiveMaxZoom ?? DEFAULT_MAX_ZOOM)}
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
            part="lightbox-close"
            onClick={onClose}
            aria-label="Close"
          >
            <CloseIcon size={18} strokeWidth={2} aria-hidden="true" />
          </button>
        </div>
      </div>

      {/* Image + caption as a flex column sized to its own content - see
          Figure.css/FigureGrid.css's __lightbox-stage. */}
      <figure
        className={`${classPrefix}__lightbox-stage`}
        part="lightbox-frame"
      >
        <div
          className={`met-lightbox-viewport${isZoomed ? " met-lightbox-viewport--zoomed" : effectiveZoomable ? " met-lightbox-viewport--zoom-enabled" : ""}`}
          ref={zoomViewportRef}
        >
          <img
            ref={zoomImgRef}
            className={`${classPrefix}__lightbox-img`}
            part="lightbox-image"
            src={current.fullSrc || current.src}
            alt={current.alt}
            draggable={false}
          />
        </div>
        {hasCaption && (
          <figcaption
            ref={captionRef}
            className={`${classPrefix}__lightbox-caption met-lightbox-caption-collapsible${current.captionAlign ? ` ${classPrefix}__lightbox-caption--${current.captionAlign}` : ""}${current.captionTextWrap && current.captionTextWrap !== "wrap" ? ` ${classPrefix}__lightbox-caption--wrap-${current.captionTextWrap}` : ""}${current.captionJustify === "always" ? ` ${classPrefix}__lightbox-caption--justify-always` : ""}`}
            part="lightbox-caption"
          >
            <div
              ref={captionContentRef}
              // --truncated (the fade mask) only applies once truncation
              // is confirmed AND the user hasn't already scrolled to the
              // end - nothing to hint at otherwise.
              className={`met-lightbox-caption-body${captionIsTruncated && !captionAtScrollEnd ? " met-lightbox-caption-body--truncated" : ""}`}
              onScroll={handleCaptionBodyScroll}
            >
              {current.badge && (
                <span className="met-lightbox-badge">{current.badge}</span>
              )}
              {current.captionHtml && (
                <RichCaption html={current.captionHtml} as="span" />
              )}
            </div>
          </figcaption>
        )}
        {hasCaption && captionIsTruncated && !captionHintDismissed && (
          // A sibling after the figcaption, not layered over the caption
          // text (overlapping it read as harder to see and disappearing
          // sooner than it actually did). Purely decorative - the fade
          // mask already conveys "more below" accessibly on its own.
          // Keyed by index so a fresh animation plays on every navigation.
          <span
            key={index}
            className="met-lightbox-caption-scroll-hint"
            aria-hidden="true"
          >
            <Mouse size={16} strokeWidth={1.75} />
          </span>
        )}
        {count > 1 && (
          <div className={`${classPrefix}__lightbox-counter`}>
            {index + 1} / {count}
          </div>
        )}
      </figure>
    </dialog>
  );
}
