import "@testing-library/jest-dom/vitest";

// jsdom doesn't implement window.scrollTo - useScrollLock calls it on
// unlock (see shared/useScrollLock.ts), which without this stub logs a
// noisy "Not implemented" virtual-console error on every test that opens
// and closes a lightbox/gallery. Non-fatal (tests still pass either way),
// but a real stub keeps output signal clean for whoever debugs a genuine
// failure later.
window.scrollTo = () => {};

// jsdom doesn't implement the Constructable Stylesheets API
// (CSSStyleSheet.replaceSync / shadowRoot.adoptedStyleSheets) at all -
// real browsers have supported it since 2023 (see shared/stylesheets.ts,
// shared/r2wcWithStyles.ts), but jsdom's DOM implementation simply has no
// concept of it, so `new CSSStyleSheet()` throws outright here. This is
// a genuine jsdom completeness gap, not a signal to weaken the
// production code with environment-detection branches - a minimal
// pass-through mock is the right fix on the TEST side: replaceSync just
// needs to not throw for component-logic tests to run (they don't assert
// on actual computed CSS, since jsdom can't do real layout/style
// computation anyway - that's exactly why this project's real-browser
// verification happens separately, via Playwright).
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
  // @ts-expect-error - a minimal stand-in, not a spec-complete polyfill;
  // only needs to support what shared/stylesheets.ts actually calls.
  globalThis.CSSStyleSheet = MockCSSStyleSheet;
}

// jsdom doesn't implement ResizeObserver at all - shared/useLightboxZoom.ts
// uses one to track the lightbox image's actual rendered width so the
// toolbar/caption frame can hug it (see that file's own comment for the
// full root-cause explanation). Same policy as the CSSStyleSheet mock
// above: this is a genuine jsdom completeness gap, not a signal to add
// environment-detection branches to production code. Component-logic
// tests here don't assert on real computed layout anyway (jsdom can't do
// that - real-browser verification happens separately via Playwright),
// so a minimal no-op stand-in is the right fix, not a spec-complete
// polyfill.
if (typeof globalThis.ResizeObserver === "undefined") {
  class MockResizeObserver {
    observe() {}
    unobserve() {}
    disconnect() {}
  }
  globalThis.ResizeObserver = MockResizeObserver;
}
