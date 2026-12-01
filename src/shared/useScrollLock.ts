import { useEffect } from "react";

// Module-level, ref-counted rather than a plain boolean: if two lightbox
// instances were ever locked at once, the second to close must not
// restore scrolling while the first is still open.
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
    // overflow:hidden alone does not block every scroll input (confirmed:
    // window.scrollTo() and arrow/Page-Down keys still moved scrollY with
    // it set). Pulling body out of flow via position:fixed leaves nothing
    // scrollable for wheel, touch, keyboard, or script to act on.
    savedScrollY = window.scrollY;
    previousBodyStyle = {
      position: document.body.style.position,
      top: document.body.style.top,
      width: document.body.style.width,
      overflow: document.body.style.overflow,
      // Captured even though paddingRight is overwritten below, so a
      // page with its own pre-existing inline paddingRight gets it back
      // on unlock rather than wiped to "".
      paddingRight: document.body.style.paddingRight,
    };

    const scrollbarWidth =
      window.innerWidth - document.documentElement.clientWidth;

    document.body.style.position = "fixed";
    document.body.style.top = `-${savedScrollY}px`;
    document.body.style.width = "100%";
    document.body.style.overflow = "hidden";
    // Compensates for the scrollbar disappearing, which would otherwise
    // shift the page sideways the instant the overlay opens.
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
    // position:fixed reset window.scrollY to 0 while locked; restore it
    // so the page doesn't visibly jump to the top on close. "instant": on
    // a site with `scroll-behavior: smooth` a plain scrollTo() would
    // animate the whole page back down from the top on every close.
    window.scrollTo({ top: savedScrollY, left: 0, behavior: "instant" });
    previousBodyStyle = null;
  }
}

/**
 * Locks page scroll while `active` is true, for a lightbox/gallery
 * overlay. Pass `isOpen` from `useLightboxState` (not `isOpen &&
 * !isClosing`) so scroll stays locked through the close animation too.
 *
 * Still needed with a native `<dialog>`-based lightbox: a real modal
 * dialog marks the rest of the page inert (blocking focus/click) but does
 * not by itself stop wheel/keyboard scroll from chaining through to the
 * document behind it - confirmed in Chromium even with `overscroll-
 * behavior: contain` set on the dialog.
 */
export function useScrollLock(active: boolean) {
  useEffect(() => {
    if (!active) return;
    lock();
    return () => unlock();
  }, [active]);
}
