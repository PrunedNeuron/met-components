import { render } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import {
  type AnimationStyle,
  useEntranceAnimation,
} from "./useEntranceAnimation";

// jsdom has no real IntersectionObserver or layout, so this verifies the
// hook's actual branching logic (does nothing for "none", jumps straight
// to the final state when prefers-reduced-motion is set) rather than the
// animation's visual output, which isn't meaningfully testable outside a
// real browser.
function Harness({ style }: { style: AnimationStyle }) {
  const ref = useEntranceAnimation<HTMLDivElement>(style);
  return <div ref={ref} data-testid="target" />;
}

function Pair() {
  const first = useEntranceAnimation<HTMLDivElement>("fade");
  const second = useEntranceAnimation<HTMLDivElement>("fade-up");
  return (
    <>
      <div ref={first} />
      <div ref={second} />
    </>
  );
}

describe("useEntranceAnimation", () => {
  it("does not create an IntersectionObserver when animation is 'none'", () => {
    const observeSpy = vi.fn();
    const OriginalIO = window.IntersectionObserver;
    // @ts-expect-error - minimal test stub, not a full IntersectionObserver
    window.IntersectionObserver = class {
      observe = observeSpy;
      unobserve = vi.fn();
      disconnect = vi.fn();
    };

    render(<Harness style="none" />);
    expect(observeSpy).not.toHaveBeenCalled();

    window.IntersectionObserver = OriginalIO;
  });

  it("creates an observer for a real animation style", () => {
    const observeSpy = vi.fn();
    const OriginalIO = window.IntersectionObserver;
    // @ts-expect-error - minimal test stub, not a full IntersectionObserver
    window.IntersectionObserver = class {
      observe = observeSpy;
      unobserve = vi.fn();
      disconnect = vi.fn();
    };

    render(<Harness style="fade-up" />);
    expect(observeSpy).toHaveBeenCalledTimes(1);

    window.IntersectionObserver = OriginalIO;
  });

  it("pools compatible elements into one observer and unregisters each on cleanup", () => {
    const observe = vi.fn();
    const unobserve = vi.fn();
    const disconnect = vi.fn();
    const OriginalIO = window.IntersectionObserver;
    const observerConstructor = vi.fn();
    // @ts-expect-error minimal observer stub
    window.IntersectionObserver = class {
      constructor(callback: IntersectionObserverCallback) {
        observerConstructor(callback);
      }
      observe = observe;
      unobserve = unobserve;
      disconnect = disconnect;
    };
    const view = render(<Pair />);
    expect(observerConstructor).toHaveBeenCalledTimes(1);
    expect(observe).toHaveBeenCalledTimes(2);
    view.unmount();
    expect(unobserve).toHaveBeenCalledTimes(2);
    expect(disconnect).toHaveBeenCalledTimes(1);
    window.IntersectionObserver = OriginalIO;
  });

  it("skips the observer entirely and shows the final state immediately when prefers-reduced-motion is set", () => {
    const originalMatchMedia = window.matchMedia;
    window.matchMedia = vi.fn().mockReturnValue({ matches: true });

    const observeSpy = vi.fn();
    const OriginalIO = window.IntersectionObserver;
    // @ts-expect-error - minimal test stub, not a full IntersectionObserver
    window.IntersectionObserver = class {
      observe = observeSpy;
      unobserve = vi.fn();
      disconnect = vi.fn();
    };

    const { getByTestId } = render(<Harness style="fade-up" />);
    expect(observeSpy).not.toHaveBeenCalled();
    expect(getByTestId("target")).toHaveStyle({ opacity: "1" });

    window.IntersectionObserver = OriginalIO;
    window.matchMedia = originalMatchMedia;
  });
});
