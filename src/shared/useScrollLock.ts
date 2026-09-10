import { useEffect } from "react";

// Module-level (not per-instance) ref count: if a Figure lightbox and a
// FigureGrid gallery could ever both be locking scroll at once - or two
// Figure instances on the same page, each with their own lightbox state -
// the second one to close must NOT restore scrolling while the first is
// still open. Counting instances rather than treating it as a plain
// boolean is what makes this safe to call from multiple independent
// component instances without them stepping on each other.
let lockCount = 0;
let savedScrollY = 0;
let previousBodyStyle: {
  position: string;
  top: string;
  width: string;
  overflow: string;
  paddingRight: string;
} | null = null;

function lock() {
  if (lockCount === 0) {
    // Plain `document.body.style.overflow = "hidden"` LOOKS like it
    // should be sufficient, and does hide the scrollbar, but does not
    // reliably block every form of scrolling - confirmed empirically
    // with Playwright: window.scrollTo() (and by extension, arrow
    // keys/Page Down/spacebar, which the browser implements the same
    // way) still moved window.scrollY even with body overflow set to
    // hidden. The position:fixed technique below is what actually
    // prevents ALL of it: pulling body out of normal flow via
    // position:fixed means there is no scrollable content left in the
    // document at all for any scroll mechanism - wheel, touch, keyboard,
    // or programmatic - to act on.
    savedScrollY = window.scrollY;
    previousBodyStyle = {
      position: document.body.style.position,
      top: document.body.style.top,
      width: document.body.style.width,
      overflow: document.body.style.overflow,
      // Captured even though the very next lines below may overwrite
      // it - a real, previously-shipping bug: unlock() unconditionally
      // reset paddingRight to "", which meant a page with its own
      // pre-existing inline paddingRight (unrelated to this scrollbar
      // compensation entirely) had that value permanently wiped the
      // first time a lightbox opened and closed, not merely restored to
      // whatever this function itself had set.
      paddingRight: document.body.style.paddingRight,
    };

    const scrollbarWidth =
      window.innerWidth - document.documentElement.clientWidth;

    document.body.style.position = "fixed";
    document.body.style.top = `-${savedScrollY}px`;
    document.body.style.width = "100%";
    document.body.style.overflow = "hidden";
    // Compensates for the scrollbar disappearing, which would otherwise
    // shift the whole page a few pixels sideways the instant the overlay
    // opens - a small but noticeable jump on desktop browsers that show a
    // reserved-width scrollbar.
    if (scrollbarWidth > 0) {
      const currentPaddingRight =
        Number.parseFloat(getComputedStyle(document.body).paddingRight) || 0;
      document.body.style.paddingRight = `${currentPaddingRight + scrollbarWidth}px`;
    }
  }
  lockCount++;
}

function unlock() {
  lockCount = Math.max(0, lockCount - 1);
  if (lockCount === 0 && previousBodyStyle) {
    document.body.style.position = previousBodyStyle.position;
    document.body.style.top = previousBodyStyle.top;
    document.body.style.width = previousBodyStyle.width;
    document.body.style.overflow = previousBodyStyle.overflow;
    document.body.style.paddingRight = previousBodyStyle.paddingRight;
    // Restore the exact scroll position - taking body out of flow via
    // position:fixed resets window.scrollY to 0 while locked, so without
    // this the page would silently jump to the top the moment the
    // overlay closes.
    window.scrollTo(0, savedScrollY);
    previousBodyStyle = null;
  }
}

/**
 * Locks page scroll while `active` is true - for use while a
 * lightbox/gallery overlay is open. Ref-counted at module scope (see
 * `lockCount` above) so multiple simultaneously-mounted instances - or
 * one instance's open/close cycling while React batches updates - never
 * restore scrolling while another is still relying on it being locked.
 *
 * Deliberately keyed off a plain `active` boolean rather than
 * useLightboxState's isOpen/isClosing split: scroll should stay
 * locked through the whole close ANIMATION too (the page behind a
 * still-visible, still-animating-out overlay shouldn't be scrollable),
 * so callers should pass `isOpen` from useLightboxState directly -
 * its `isOpen` already stays true through the "closing" state, only
 * flipping false once the overlay is actually gone.
 *
 * Still needed after Phase 7's migration of the lightbox to a native
 * `<dialog>` (shared/Lightbox.tsx) - confirmed empirically, not assumed,
 * that a real modal dialog does NOT by itself stop the rest of the page
 * from scrolling. A real-browser measurement (Chromium, via Playwright):
 * with a full-viewport modal `<dialog>` open - its own box covering the
 * entire visible area, `overflow-y: auto` AND `overscroll-behavior:
 * contain` both set - a mouse-wheel or ArrowDown/PageDown input still
 * scroll-chained straight through to the real document whenever the
 * dialog's own content had nothing to scroll internally. "Inert"
 * background content (the part of the spec that actually IS automatic
 * for a modal dialog) stops focus and click, it does not stop scroll
 * chaining - this hook's `position: fixed` body technique remains the
 * only technique confirmed to prevent that.
 */
export function useScrollLock(active: boolean) {
  useEffect(() => {
    if (!active) return;
    lock();
    return () => unlock();
  }, [active]);
}
