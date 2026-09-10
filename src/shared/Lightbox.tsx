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
} from "./icons";
import { RichCaption } from "./RichCaption";
import { useExpandableCaption } from "./useExpandableCaption";
import { useImageDownload } from "./useImageDownload";
import { useLightboxCaptionHeight } from "./useLightboxCaptionHeight";
import { useLightboxCaptionWidth } from "./useLightboxCaptionWidth";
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
  // stage/-img/-close/-caption/-prev/-next/-counter`) because Figure.css
  // and FigureGrid.css still define a different max-width for their own
  // `__lightbox-stage` (FigureGrid reserves extra room for prev/next) -
  // keeping the selectors distinct means neither stylesheet needed to
  // change for this extraction. Every OTHER class here (met-lightbox,
  // met-lightbox-toolbar, met-lightbox-viewport, met-lightbox-icon-btn,
  // etc.) is already fully shared and unprefixed.
  classPrefix: "met-figure" | "met-figure-grid";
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
  //
  // Kept as an explicit, manual restore rather than relying on
  // showModal()'s own spec'd "remember and restore the previously
  // focused element" behavior - confirmed empirically (real Chromium,
  // via Playwright) that this native restoration does NOT actually fire
  // for a <dialog> hosted inside an open Shadow DOM: closing such a
  // dialog (whether via Escape or an explicit .close() call) leaves
  // focus wherever it was INSIDE the dialog, it never returns to
  // whatever was focused before showModal() was called. A real, confirmed
  // platform gap in this browser, not a hypothetical - Phase 7's own
  // migration notes (PROJECT_PLAN.md §5) document the measurement.
  restoreFocusRef: React.RefObject<HTMLElement | null>;
  zoomable: boolean;
  maxZoom?: number;
}

/**
 * The single implementation of "a lightbox showing one or more images,
 * with zoom/pan, download, a height-capped scrollable caption, and - once
 * there's more than one image - prev/next navigation and a counter." Figure
 * renders this with a one-element `images` array (prev/next and the
 * counter never appear, since `images.length > 1` is never true);
 * FigureGrid's gallery is the identical component with its full image
 * list. This is what actually eliminates the ~150 lines of nearly
 * verbatim duplicated JSX and behavior (focus management, Escape/arrow
 * keys, scroll lock, zoom-reset-on-navigate) that previously existed
 * separately in Figure.tsx and FigureGrid.tsx - see PROJECT_PLAN.md §5
 * Phase 2 for the full before/after rationale.
 *
 * Phase 7 migrated this from a hand-rolled `position: fixed` overlay
 * portaled to document.body (shared/LightboxPortal.tsx, now deleted) to a
 * native <dialog> rendered directly inside the custom element's own
 * Shadow DOM, shown via `.showModal()`. Confirmed empirically (real
 * Chromium, via Playwright, before touching this file - see
 * PROJECT_PLAN.md §5 Phase 7) that a <dialog> promoted to the browser's
 * top layer resolves its `position: fixed` box against the TRUE viewport
 * regardless of any ancestor's `transform`/`filter`/`contain` - the exact
 * containment hazard the portal existed to work around - so the portal,
 * its `:host`-rewriting global-stylesheet-injection hack, and the
 * `withoutDisplayContents` custom-property reapplication it needed are
 * all gone: this dialog is a normal descendant of the same shadow root
 * (and the same `styleVars`-carrying wrapper div - see Figure.tsx/
 * FigureGrid.tsx) as the on-page figure, so it inherits every design
 * token and gets its CSS from the shadow root's already-adopted
 * stylesheets exactly like everything else - confirmed top-layer
 * promotion does NOT affect normal DOM-tree CSS inheritance, only
 * painting/stacking order. The same applies to KaTeX/MathJax's caption
 * CSS: RichCaption's own `adoptIntoShadowRoot` (shared/stylesheets.ts)
 * now reaches the lightbox's caption automatically, the same way it
 * already does for the on-page caption - no lightbox-specific plumbing
 * needed anymore (contrast the old `getCachedKatexCss()`/`portalCss`
 * string-concatenation this file used to do).
 *
 * What Phase 7 did NOT get to remove, confirmed empirically rather than
 * assumed from the platform's marketing:
 * - `useScrollLock` - a real modal dialog does not, by itself, prevent
 *   the REST of the page from scrolling via wheel/keyboard. Confirmed via
 *   a real-browser measurement: even with the dialog covering the full
 *   viewport (backdrop included) and `overscroll-behavior: contain` set
 *   on it, a wheel/PageDown/ArrowDown input still scroll-chained straight
 *   through to the real document when the dialog's own box had nothing
 *   to scroll internally - "inert" background content stops focus/click,
 *   it does not stop scroll-chaining. `useScrollLock`'s `position: fixed`
 *   body technique remains the only technique confirmed to actually
 *   prevent all of it (matching that hook's own pre-existing findings for
 *   the ORIGINAL portal-based overlay).
 * - Explicit initial/restore focus management - see restoreFocusRef's own
 *   doc comment above for the confirmed native-restore gap. Native
 *   autofocus-on-open also isn't good enough on its own: it targets the
 *   first focusable DESCENDANT in DOM order, which in this markup is the
 *   prev/next or download button, not the close button this project
 *   deliberately focuses first - so that's kept explicit too.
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

  const {
    zoom,
    isZoomed,
    imgRef: zoomImgRef,
    viewportRef: zoomViewportRef,
    imgStyle: zoomImgStyle,
    reset: resetZoom,
    zoomIn,
    zoomOut,
    imgEl,
    viewportEl,
  } = useLightboxZoom(zoomable, maxZoom);
  const { state: downloadState, download } = useImageDownload();
  const { isTruncated: captionIsTruncated, contentRef: captionContentRef } =
    useExpandableCaption(current?.captionHtml ?? "");
  // One shared callback ref for the caption element - both measurement
  // hooks below need it (see useLightboxCaptionWidth's own comment on
  // why it takes this as a plain argument rather than owning its own
  // ref).
  const [captionEl, setCaptionEl] = useState<HTMLElement | null>(null);
  const captionRef = useCallback((node: HTMLElement | null) => {
    setCaptionEl(node);
  }, []);
  // There is no "Show more"/"Show less" toggle anymore - the caption body
  // is ALWAYS the same size and ALWAYS scrollable when its content doesn't
  // fit (a direct, explicit ask: the toggle produced only a minimal visual
  // change since the box was already sized identically either way, so a
  // click to reveal it wasn't earning its place). Two things replace it,
  // together: the fade-to-transparent mask at the bottom edge
  // (figure-base.css's --truncated class, applied below) is a persistent,
  // low-key cue that survives scrolling; `captionAtScrollEnd` additionally
  // tracks whether the user has actually reached the bottom, so that mask
  // disappears once there's genuinely nothing left below, rather than
  // implying more content than is left. The second cue - a small,
  // animated "you can scroll here" icon (`met-lightbox-caption-scroll
  // -hint` below) - is a one-time, time-limited nudge, not persistent;
  // `captionHintDismissed` removes it the moment the user actually
  // scrolls, so it never lingers once its job is done.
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
  // Keeps the caption's own rendered WIDTH matched to the image's - see
  // that hook's own header comment for why this is safe from the "stuck
  // small after a resize" bug an ancestor-width sync used to have.
  useLightboxCaptionWidth(imgEl, captionEl);
  // Keeps the caption's collapse threshold (its available HEIGHT) matched
  // to the real, measured layout rather than a pure-CSS calc() - see that
  // hook's own header comment for why the calc() alone wasn't reliable
  // enough in practice.
  useLightboxCaptionHeight(dialogRef.current, viewportEl, captionEl);

  // Scroll stays locked through the whole close ANIMATION too, not just
  // while fully open - see useScrollLock's own comment for why `isOpen`
  // (not `isOpen && !isClosing`) is the correct thing to pass here. Still
  // needed post-Phase-7 - see this file's own header comment for the
  // real-browser measurement confirming a native modal dialog alone
  // doesn't prevent background scroll-chaining.
  useScrollLock(isOpen);

  // Opens/closes the native dialog in sync with isOpen - mirrors this
  // exact effect-with-cleanup shape used elsewhere in this project
  // (useScrollLock's own lock()/unlock() pair) so the SAME effect
  // instance that calls showModal() is guaranteed to call close() again,
  // whether isOpen flips back to false or the component unmounts outright.
  // Guarded with `dlg.open`/`!dlg.open` since React StrictMode's
  // dev-only double-invoke would otherwise call showModal() twice (throws
  // InvalidStateError on an already-open dialog) or close() on one that
  // was never opened.
  useEffect(() => {
    const dlg = dialogRef.current;
    if (!dlg || !isOpen) return;
    if (!dlg.open) dlg.showModal();
    return () => {
      if (dlg.open) dlg.close();
    };
  }, [isOpen]);

  // Zoom resets whenever the lightbox closes - staying zoomed in would be
  // confusing/wrong the next time this exact image opens. Lightbox itself
  // never unmounts across an open/close cycle (see useLightboxZoom's own
  // reset() doc comment for why), so nothing else would ever reset it.
  useEffect(() => {
    if (!isOpen) resetZoom();
  }, [isOpen, resetZoom]);
  // biome-ignore lint/correctness/useExhaustiveDependencies: index is an intentional trigger dependency, not read inside the effect body - resetZoom()/resetCaptionScroll() should re-run every time it changes for ANY reason (open, navigate), which is exactly what this dependency achieves.
  useEffect(() => {
    if (!isOpen) return;
    resetZoom();
    // The caption's scroll state resets on every fresh open AND every
    // gallery navigation - staying scrolled partway down (or having
    // already dismissed the scroll hint) from a PREVIOUS viewing would be
    // confusing/wrong for a caption the user hasn't actually looked at
    // yet. Needed explicitly because the caption body DIV persists across
    // opens/navigations (Lightbox itself never unmounts - same reasoning
    // as useLightboxZoom's own reset() - and even navigating within an
    // open gallery only ever re-renders this same component), so its real
    // DOM scrollTop would otherwise silently carry over from whatever it
    // was left at. A real, previously-shipping bug in the same spirit,
    // confirmed via Playwright: closing an expanded caption and reopening
    // the same figure showed it still expanded - this is the equivalent
    // reset for the "always scrollable, no toggle" redesign.
    setCaptionAtScrollEnd(false);
    setCaptionHintDismissed(false);
    const captionBodyEl = captionEl?.querySelector<HTMLElement>(
      ".met-lightbox-caption-body",
    );
    if (captionBodyEl) captionBodyEl.scrollTop = 0;
  }, [index, isOpen, resetZoom, captionEl]);

  useEffect(() => {
    if (!isOpen) return;
    // preventScroll:true - without it, focusing the close button triggers
    // the browser's default "scroll the focused element into view",
    // which fights with useScrollLock's position:fixed technique - a
    // real, confirmed interaction (see useScrollLock's own history).
    closeButtonRef.current?.focus({ preventScroll: true });
    // Only ArrowLeft/ArrowRight navigation lives here now - Escape is
    // handled by the dialog's own native `cancel` event (see the
    // onCancel prop below), which is the platform-correct hook for "the
    // user asked to dismiss this dialog" and fires for every way a real
    // browser can trigger it, not just a keydown this project happens to
    // listen for itself.
    const onKeyDown = (e: KeyboardEvent) => {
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
  }, [isOpen, index, count, onNavigate, restoreFocusRef]);

  if (!isOpen || !current) return null;

  return (
    // biome-ignore lint/a11y/useKeyWithClickEvents: onClick below is backdrop-dismiss, a pointer-only convenience; Escape (onCancel below) and the close button already cover keyboard/AT users.
    <dialog
      ref={dialogRef}
      className={`met-lightbox${isClosing ? " met-lightbox--closing" : ""}`}
      aria-label={current.alt || "Image"}
      part="lightbox"
      // The dialog's own default action for a `cancel` event (fired by
      // the browser when the user presses Escape while this is the open
      // modal) is to close it immediately, synchronously - preventDefault
      // is what routes that through the SAME animated-exit path
      // (onClose -> isClosing -> a timed unmount) every other dismissal
      // uses, instead of the image just vanishing instantly.
      onCancel={(e) => {
        e.preventDefault();
        onClose();
      }}
      // Backdrop-click-to-dismiss: a click that lands on the dialog's own
      // box (its padding area, or - since there's no element covering
      // it - the native ::backdrop pseudo-element behind it) reports the
      // dialog itself as e.target, never a descendant. Anything the user
      // actually clicked ON (the toolbar, the image, the caption) is a
      // descendant, so this only ever fires for a genuine "outside click".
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

      {/* A full-width row, not nested inside the "stage" figure below -
          see shared/figure-base.css's .met-lightbox-toolbar for why: it
          used to be a grid row inside that figure sized to match the
          image's own JS-measured width, which was both unnecessary
          (nothing here actually needs to match the image) and the direct
          cause of a real "lightbox stays stuck small after a resize" bug
          (see useLightboxZoom.ts's own historical-note comment). */}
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
          {zoomable && (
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
            part="lightbox-close"
            onClick={onClose}
            aria-label="Close"
          >
            <CloseIcon size={18} strokeWidth={2} aria-hidden="true" />
          </button>
        </div>
      </div>

      {/* The "stage" - image plus caption, laid out as a plain flex
          column that sizes to its own content instead of stretching to
          fill the dialog (see Figure.css/FigureGrid.css's own
          `__lightbox-stage` rule for the full rationale). */}
      <figure
        className={`${classPrefix}__lightbox-stage`}
        part="lightbox-frame"
      >
        <div
          className={`met-lightbox-viewport${isZoomed ? " met-lightbox-viewport--zoomed" : zoomable ? " met-lightbox-viewport--zoom-enabled" : ""}`}
          ref={zoomViewportRef}
        >
          <img
            ref={zoomImgRef}
            className={`${classPrefix}__lightbox-img`}
            part="lightbox-image"
            style={zoomImgStyle}
            src={current.fullSrc || current.src}
            alt={current.alt}
            draggable={false}
          />
        </div>
        {current.captionHtml && (
          <figcaption
            ref={captionRef}
            className={`${classPrefix}__lightbox-caption met-lightbox-caption-collapsible${current.captionAlign ? ` ${classPrefix}__lightbox-caption--${current.captionAlign}` : ""}`}
            part="lightbox-caption"
          >
            <div
              ref={captionContentRef}
              // Always capped at the same height (--met-lightbox-caption-cap,
              // shared/useLightboxCaptionHeight.ts) and always scrollable
              // via the base .met-lightbox-caption-body rule's own
              // overflow-y:auto - there's no separate "collapsed preview"
              // state to switch between anymore (see this file's own
              // comment on captionAtScrollEnd/captionHintDismissed above
              // for why). --truncated (the fade-to-transparent mask - see
              // figure-base.css) only applies once captionIsTruncated has
              // actually confirmed there's real content being cut off, AND
              // the user hasn't already scrolled all the way to the bottom
              // - a caption that fits, or one that's already been fully
              // scrolled through, has nothing left to hint at.
              className={`met-lightbox-caption-body${captionIsTruncated && !captionAtScrollEnd ? " met-lightbox-caption-body--truncated" : ""}`}
              onScroll={handleCaptionBodyScroll}
            >
              <RichCaption html={current.captionHtml} as="span" />
            </div>
          </figcaption>
        )}
        {current.captionHtml && captionIsTruncated && !captionHintDismissed && (
          // A one-time, time-limited nudge - a plain sibling AFTER the
          // figcaption (in the stage's own flex column, see
          // Figure.css/FigureGrid.css's __lightbox-stage), not layered
          // over the caption text itself. Reported directly: overlapping
          // the caption's own fade-masked region made the hint hard to
          // actually see (competing with the dimming text right behind
          // it) and read as disappearing far sooner than it actually did.
          // Sitting in the plain leftover space below the caption - the
          // same space .met-lightbox's own true-centering already leaves
          // between the stage's bottom and the dialog's edge (see that
          // rule's own comment) - keeps it clearly legible against a
          // plain backdrop for its entire visible window instead.
          // figure-base.css's own keyframe fades this out permanently
          // after ~2s, or captionHintDismissed above removes it
          // immediately the moment the user actually scrolls. Purely
          // decorative (aria-hidden), since the fade mask on the caption
          // body already conveys the same "more below" information
          // persistently and accessibly for anyone who can't see or
          // doesn't notice a brief animation. Keyed by `index` so a fresh
          // instance - and therefore a fresh animation - mounts on every
          // gallery navigation, not just the first open.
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
