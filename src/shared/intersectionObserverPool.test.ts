import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  __resetIntersectionObserverPoolForTests,
  observeOnce,
} from "./intersectionObserverPool";

// A minimal, controllable IntersectionObserver stub - tracks every
// constructed instance and lets a test manually trigger an intersection
// via the constructor's own stored callback, since jsdom has no real
// IntersectionObserver/layout to trigger one for real.
class StubObserver {
  static instances: StubObserver[] = [];
  observedElements = new Set<Element>();
  callback: IntersectionObserverCallback;
  options: IntersectionObserverInit | undefined;
  disconnectSpy = vi.fn();

  constructor(
    callback: IntersectionObserverCallback,
    options?: IntersectionObserverInit,
  ) {
    this.callback = callback;
    this.options = options;
    StubObserver.instances.push(this);
  }

  observe(el: Element) {
    this.observedElements.add(el);
  }

  unobserve(el: Element) {
    this.observedElements.delete(el);
  }

  disconnect() {
    this.disconnectSpy();
    this.observedElements.clear();
  }

  triggerIntersect(el: Element) {
    this.callback(
      [{ target: el, isIntersecting: true } as IntersectionObserverEntry],
      this as unknown as IntersectionObserver,
    );
  }
}

describe("intersectionObserverPool", () => {
  let OriginalIO: typeof IntersectionObserver;

  beforeEach(() => {
    __resetIntersectionObserverPoolForTests();
    StubObserver.instances = [];
    OriginalIO = window.IntersectionObserver;
    // biome-ignore lint/suspicious/noExplicitAny: a deliberately minimal test stub, not a full IntersectionObserver
    window.IntersectionObserver = StubObserver as any;
  });

  afterEach(() => {
    window.IntersectionObserver = OriginalIO;
  });

  it("shares one observer instance across multiple elements at the same threshold", () => {
    const elA = document.createElement("div");
    const elB = document.createElement("div");
    observeOnce(elA, 0.15, vi.fn());
    observeOnce(elB, 0.15, vi.fn());

    expect(StubObserver.instances).toHaveLength(1);
    expect(StubObserver.instances[0]?.observedElements.size).toBe(2);
  });

  it("creates a separate observer per distinct threshold", () => {
    const elA = document.createElement("div");
    const elB = document.createElement("div");
    observeOnce(elA, 0.15, vi.fn());
    observeOnce(elB, 0.5, vi.fn());

    expect(StubObserver.instances).toHaveLength(2);
  });

  it("calls the right element's callback exactly once, then stops observing it", () => {
    const el = document.createElement("div");
    const callback = vi.fn();
    observeOnce(el, 0.15, callback);

    const observer = StubObserver.instances[0] as StubObserver;
    observer.triggerIntersect(el);
    expect(callback).toHaveBeenCalledTimes(1);
    expect(observer.observedElements.has(el)).toBe(false);

    // A second, spurious intersection callback for the same element
    // (already unobserved) must not re-fire.
    observer.triggerIntersect(el);
    expect(callback).toHaveBeenCalledTimes(1);
  });

  it("does not confuse two elements sharing the same pooled observer", () => {
    const elA = document.createElement("div");
    const elB = document.createElement("div");
    const callbackA = vi.fn();
    const callbackB = vi.fn();
    observeOnce(elA, 0.15, callbackA);
    observeOnce(elB, 0.15, callbackB);

    const observer = StubObserver.instances[0] as StubObserver;
    observer.triggerIntersect(elA);
    expect(callbackA).toHaveBeenCalledTimes(1);
    expect(callbackB).not.toHaveBeenCalled();
    expect(observer.observedElements.has(elA)).toBe(false);
    expect(observer.observedElements.has(elB)).toBe(true);
  });

  it("the disposer unobserves and prevents a late callback from firing after early cleanup", () => {
    const el = document.createElement("div");
    const callback = vi.fn();
    const dispose = observeOnce(el, 0.15, callback);

    dispose();
    const observer = StubObserver.instances[0] as StubObserver;
    expect(observer.observedElements.has(el)).toBe(false);

    // Simulates a stray callback firing after disposal (e.g. a queued
    // microtask) - must not still be wired to the (already-disposed)
    // caller's callback.
    observer.triggerIntersect(el);
    expect(callback).not.toHaveBeenCalled();
  });
});
