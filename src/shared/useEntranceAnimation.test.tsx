import { render } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { __resetIntersectionObserverPoolForTests } from "./intersectionObserverPool";
import {
  type AnimationStyle,
  useEntranceAnimation,
} from "./useEntranceAnimation";

// The pool is a module-level singleton (by design - see
// intersectionObserverPool.ts) that otherwise persists across every test
// in this file, including whichever window.IntersectionObserver stub
// happened to be active when it was first built - reset before each test
// so a test's own stub always builds its own fresh pooled observer.
beforeEach(() => {
  __resetIntersectionObserverPoolForTests();
});

// jsdom has no real IntersectionObserver or layout, so this verifies the
// hook's actual branching logic (does nothing for "none", jumps straight
// to the final state when prefers-reduced-motion is set) rather than the
// animation's visual output, which isn't meaningfully testable outside a
// real browser.
function Harness({ style }: { style: AnimationStyle }) {
  const ref = useEntranceAnimation<HTMLDivElement>(style);
  return <div ref={ref} data-testid="target" />;
}

describe("useEntranceAnimation", () => {
  it("does not create an IntersectionObserver when animation is 'none'", () => {
    const observeSpy = vi.fn();
    const OriginalIO = window.IntersectionObserver;
    // @ts-expect-error - minimal test stub, not a full IntersectionObserver
    window.IntersectionObserver = class {
      observe = observeSpy;
      disconnect = vi.fn();
      unobserve = vi.fn();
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
      disconnect = vi.fn();
      unobserve = vi.fn();
    };

    render(<Harness style="fade-up" />);
    expect(observeSpy).toHaveBeenCalledTimes(1);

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
      disconnect = vi.fn();
      unobserve = vi.fn();
    };

    const { getByTestId } = render(<Harness style="fade-up" />);
    expect(observeSpy).not.toHaveBeenCalled();
    expect(getByTestId("target")).toHaveStyle({ opacity: "1" });

    window.IntersectionObserver = OriginalIO;
    window.matchMedia = originalMatchMedia;
  });
});
