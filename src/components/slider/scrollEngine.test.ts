import { afterEach, describe, expect, it, vi } from "vitest";
import { createScrollEngine } from "./scrollEngine";

type Callback = (entries: IntersectionObserverEntry[]) => void;

describe("createScrollEngine", () => {
  const original = globalThis.IntersectionObserver;
  afterEach(() => {
    globalThis.IntersectionObserver = original;
  });

  it("ignores a slide only peeking in, as at the end of a strip", () => {
    let report: Callback = () => {};
    globalThis.IntersectionObserver = class {
      constructor(cb: Callback) {
        report = cb;
      }
      observe() {}
      disconnect() {}
    } as unknown as typeof IntersectionObserver;
    const track = document.createElement("div");
    const slides = [0, 1, 2].map(() => document.createElement("div"));
    track.append(...slides);
    const onIndex = vi.fn();
    const engine = createScrollEngine({
      track,
      slides,
      onIndex,
      onStep: () => {},
      align: "start",
      reducedMotion: () => false,
    });
    const entry = (target: Element, ratio: number) =>
      ({
        target,
        intersectionRatio: ratio,
        // Per spec, true for any overlap, however small.
        isIntersecting: ratio > 0,
      }) as IntersectionObserverEntry;
    report([entry(slides[1] as Element, 0.06), entry(slides[2] as Element, 1)]);
    expect(onIndex).toHaveBeenLastCalledWith(2, true);
    engine.destroy();
  });
});
