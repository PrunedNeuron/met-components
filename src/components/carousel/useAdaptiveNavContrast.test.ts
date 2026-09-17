import { renderHook } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { useAdaptiveNavContrast } from "./useAdaptiveNavContrast";

// Real DOM elements (not mocks) for the refs this hook reads directly -
// jsdom images never actually decode/paint, so every test here drives
// `img.complete`/`naturalWidth` and dispatches `load`/`error` by hand.
function makeButtons() {
  const prev = document.createElement("button");
  const next = document.createElement("button");
  return {
    prevRef: { current: prev },
    nextRef: { current: next },
    prev,
    next,
  };
}

describe("useAdaptiveNavContrast - stale tone on a not-yet-loaded/failed image", () => {
  it("clears a previous slide's data-tone immediately when the new active image isn't loaded yet, rather than leaving it stuck", () => {
    const { prevRef, nextRef, prev, next } = makeButtons();
    prev.dataset.tone = "dark";
    next.dataset.tone = "dark";

    const img = document.createElement("img");
    Object.defineProperty(img, "complete", {
      value: false,
      configurable: true,
    });

    const { result } = renderHook(() =>
      useAdaptiveNavContrast(prevRef, nextRef, () => img),
    );
    result.current.recompute();

    // Regression test for a real, confirmed bug: this used to only
    // register a `load` listener and return, leaving whichever tone the
    // PREVIOUS active image resolved to lingering on both buttons.
    expect(prev.dataset.tone).toBeUndefined();
    expect(next.dataset.tone).toBeUndefined();
  });

  it("never re-invokes recompute for an image that fails to load - error must be listened for too, not just load", () => {
    const { prevRef, nextRef } = makeButtons();
    const img = document.createElement("img");
    Object.defineProperty(img, "complete", {
      value: false,
      configurable: true,
    });
    const addEventListenerSpy = vi.spyOn(img, "addEventListener");

    const { result } = renderHook(() =>
      useAdaptiveNavContrast(prevRef, nextRef, () => img),
    );
    result.current.recompute();

    const listenedEvents = addEventListenerSpy.mock.calls.map(
      (call) => call[0],
    );
    expect(listenedEvents).toContain("load");
    // Regression test for a real, confirmed bug: a genuinely failed
    // image never fires `load` at all, so without also listening for
    // `error`, `recompute` would never run again for this slide - the
    // stale tone (now correctly cleared to the safe default by the
    // assertion above) would never get a chance to resolve to a real
    // one either, even after a later successful image swap on the same
    // <img> element.
    expect(listenedEvents).toContain("error");
  });
});
