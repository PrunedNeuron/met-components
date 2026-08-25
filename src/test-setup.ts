import "@testing-library/jest-dom/vitest";

// jsdom doesn't implement window.scrollTo - useScrollLock calls it on
// unlock (see shared/useScrollLock.ts), which without this stub logs a
// noisy "Not implemented" virtual-console error on every test that opens
// and closes a lightbox/gallery. Non-fatal (tests still pass either way),
// but a real stub keeps output signal clean for whoever debugs a genuine
// failure later.
window.scrollTo = () => {};
