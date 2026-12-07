import "@testing-library/jest-dom/vitest";

// Tell React that Vitest runs a supported act() environment.
Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });

// The mocks below all patch genuine jsdom completeness gaps (APIs real
// browsers support that jsdom doesn't implement at all), not signals to
// add environment-detection branches to production code. None assert on
// real computed layout/style - that's covered separately by Playwright.

// Silences a noisy "Not implemented" console error from useScrollLock's
// unlock() call.
window.scrollTo = () => {};

// Constructable Stylesheets (CSSStyleSheet.replaceSync /
// shadowRoot.adoptedStyleSheets) - see shared/stylesheets.ts.
if (
  typeof CSSStyleSheet !== "undefined" &&
  !CSSStyleSheet.prototype.replaceSync
) {
  CSSStyleSheet.prototype.replaceSync = function replaceSync() {};
}
if (typeof globalThis.CSSStyleSheet === "undefined") {
  class MockCSSStyleSheet {
    replaceSync(_cssText: string) {}
  }
  // @ts-expect-error - a minimal stand-in, not a spec-complete polyfill.
  globalThis.CSSStyleSheet = MockCSSStyleSheet;
}

// ResizeObserver - used throughout the lightbox sizing hooks.
if (typeof globalThis.ResizeObserver === "undefined") {
  class MockResizeObserver {
    observe() {}
    unobserve() {}
    disconnect() {}
  }
  globalThis.ResizeObserver = MockResizeObserver;
}

// IntersectionObserver - jsdom implements no IntersectionObserver at
// all. Needed by shared/useEntranceAnimation.ts, which now runs by
// default for any Figure/FigureGrid using the "fade-up" baseline
// loadAnimation (architecture overhaul phase 4b - see Figure.tsx),
// rather than only when a test explicitly opted into an animation
// value. A no-op stand-in (never actually invoking the intersection
// callback, same as useEntranceAnimation.test.tsx's own pre-existing
// per-test stub) is enough for every test that isn't specifically
// exercising entrance-animation behavior itself - those tests still set
// up and restore their own more capable local stub, same as before.
if (typeof globalThis.IntersectionObserver === "undefined") {
  class MockIntersectionObserver {
    observe() {}
    unobserve() {}
    disconnect() {}
  }
  // @ts-expect-error - a minimal stand-in, not a spec-complete polyfill.
  globalThis.IntersectionObserver = MockIntersectionObserver;
}

// PointerEvent + Element.setPointerCapture/releasePointerCapture -
// jsdom implements neither at all (confirmed: no global PointerEvent
// constructor, and calling setPointerCapture throws "is not a function").
// Needed by shared/useLightboxZoom.ts's native pointer-event wiring
// (drag-to-pan, click/tap-to-zoom, two-finger pinch-to-zoom). This
// stand-in only reproduces what that code actually reads
// (pointerId/pointerType/clientX/clientY) and calls (capture/release as
// harmless no-ops - there's no real pointer routing to preserve in a
// synthetic test DOM to begin with).
if (typeof globalThis.PointerEvent === "undefined") {
  class MockPointerEvent extends MouseEvent {
    readonly pointerId: number;
    readonly pointerType: string;
    constructor(type: string, params: PointerEventInit = {}) {
      super(type, params);
      this.pointerId = params.pointerId ?? 0;
      this.pointerType = params.pointerType ?? "mouse";
    }
  }
  // @ts-expect-error - a minimal stand-in, not a spec-complete polyfill.
  globalThis.PointerEvent = MockPointerEvent;
}
if (!Element.prototype.setPointerCapture) {
  Element.prototype.setPointerCapture = () => {};
  Element.prototype.releasePointerCapture = () => {};
  Element.prototype.hasPointerCapture = () => false;
}

// Element.scrollIntoView - jsdom implements no real layout/scrolling, so
// this is entirely absent (confirmed: calling it throws "is not a
// function"). Needed by shared/scholarNavigation.ts's real click/deep-link
// navigation path, which several scholarly reference tests now exercise
// end to end. A harmless no-op, same as window.scrollTo above.
if (!Element.prototype.scrollIntoView) {
  Element.prototype.scrollIntoView = () => {};
}

// jsdom's HTMLDialogElement has no showModal/close at all (confirmed:
// jsdom 25's impl is a bare subclass with neither method). `.open` is
// already a working reflected attribute without help. This stand-in only
// reproduces what this project's own logic depends on: toggling `.open`
// and close() firing a real `close` event.
if (
  typeof HTMLDialogElement !== "undefined" &&
  !HTMLDialogElement.prototype.showModal
) {
  HTMLDialogElement.prototype.showModal = function showModal() {
    this.setAttribute("open", "");
  };
  HTMLDialogElement.prototype.close = function close() {
    this.removeAttribute("open");
    this.dispatchEvent(new Event("close"));
  };
}
