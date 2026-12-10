import { render } from "@testing-library/react";
import { act, useLayoutEffect } from "react";
import { flushSync } from "react-dom";
import { createRoot, type Root } from "react-dom/client";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { __resetIntersectionObserverPoolForTests } from "./intersectionObserverPool";
import {
  type AnimationStyle,
  useEntranceAnimation,
} from "./useEntranceAnimation";

const motion = vi.hoisted(() => ({ throws: false }));
// jsdom has no Web Animations API: a minimal Element.animate stand-in.
Element.prototype.animate = function animate() {
  if (motion.throws) throw new Error("no WAAPI");
  return {
    finished: Promise.resolve(),
    cancel: () => {},
  } as unknown as Animation;
};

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

  it("hides the element before the commit that renders it is painted", () => {
    const OriginalIO = window.IntersectionObserver;
    // @ts-expect-error - minimal test stub, not a full IntersectionObserver
    window.IntersectionObserver = class {
      observe = vi.fn();
      disconnect = vi.fn();
      unobserve = vi.fn();
    };
    let opacityInLayoutPhase = "";
    function Probe() {
      const ref = useEntranceAnimation<HTMLDivElement>("fade-up");
      // Declared after the hook: runs after its layout effect, still
      // before paint.
      useLayoutEffect(() => {
        opacityInLayoutPhase = ref.current?.style.opacity ?? "";
      });
      return <div ref={ref} />;
    }
    render(<Probe />);
    expect(opacityInLayoutPhase).toBe("0");
    window.IntersectionObserver = OriginalIO;
  });
});

describe("useEntranceAnimation inside a custom element", () => {
  const roots = new Set<Root>();
  function trackedRoot(container: ShadowRoot) {
    const root = createRoot(container);
    roots.add(root);
    return root;
  }
  let io: { observe: ReturnType<typeof vi.fn>; fire: () => void };
  let OriginalIO: typeof IntersectionObserver;

  beforeEach(() => {
    OriginalIO = window.IntersectionObserver;
    const observed: Element[] = [];
    let callback: IntersectionObserverCallback = () => {};
    io = {
      observe: vi.fn((el: Element) => observed.push(el)),
      fire: () =>
        callback(
          observed.map((target) => ({ target, isIntersecting: true }) as never),
          {} as IntersectionObserver,
        ),
    };
    window.IntersectionObserver = class {
      constructor(cb: IntersectionObserverCallback) {
        callback = cb;
      }
      observe = io.observe;
      disconnect = vi.fn();
      unobserve = vi.fn();
    } as unknown as typeof IntersectionObserver;
    motion.throws = false;
    return () => {
      act(() => {
        for (const root of roots) root.unmount();
        roots.clear();
        document.body.replaceChildren();
      });
      window.IntersectionObserver = OriginalIO;
    };
  });

  /** A shadow host rendering `<Harness>` - like a real component. */
  function mountInHost(lightChild: boolean | string = false) {
    const host = document.createElement("x-entrance-host");
    if (lightChild)
      host.innerHTML =
        typeof lightChild === "string"
          ? lightChild
          : "<img alt='' slot='met-fallback'>";
    document.body.append(host);
    const shadow = host.attachShadow({ mode: "open" });
    const root = trackedRoot(shadow);
    act(() => {
      flushSync(() => root.render(<Harness style="fade-up" />));
    });
    const target = shadow.querySelector<HTMLElement>("[data-testid=target]");
    return { host, root, target: target as HTMLElement };
  }

  it("never hides content the reader can already see (server-rendered fallback on screen)", () => {
    const spy = vi
      .spyOn(HTMLElement.prototype, "getBoundingClientRect")
      .mockReturnValue({
        top: 10,
        left: 10,
        right: 210,
        bottom: 110,
        width: 200,
        height: 100,
      } as DOMRect);
    const { target } = mountInHost(true);
    expect(target.style.opacity).toBe("1");
    expect(io.observe).not.toHaveBeenCalled();
    spy.mockRestore();
  });

  it("still animates when the only server-rendered child is the hidden fallback text (never shown while JavaScript runs)", () => {
    const spy = vi
      .spyOn(HTMLElement.prototype, "getBoundingClientRect")
      .mockReturnValue({
        top: 10,
        left: 10,
        right: 210,
        bottom: 110,
        width: 200,
        height: 100,
      } as DOMRect);
    const { target } = mountInHost(
      "<div slot='met-fallback' data-met-fallback-text><h3>Title</h3></div>",
    );
    expect(target.style.opacity).toBe("0");
    expect(io.observe).toHaveBeenCalledTimes(1);
    spy.mockRestore();
  });

  it("still animates content that is off screen at upgrade", () => {
    // jsdom lays nothing out: every rect is empty, i.e. off screen.
    const { target } = mountInHost(true);
    expect(target.style.opacity).toBe("0");
    expect(io.observe).toHaveBeenCalledTimes(1);
  });

  it("plays once per element: a remount after the reveal does not hide it again", async () => {
    const { host, root } = await act(async () => mountInHost());
    await act(async () => {
      io.fire();

      root.unmount();
    });
    const again = trackedRoot(host.shadowRoot as ShadowRoot);
    await act(async () => {
      flushSync(() => again.render(<Harness style="fade-up" />));
    });
    const target = host.shadowRoot?.querySelector<HTMLElement>(
      "[data-testid=target]",
    );
    expect(target?.style.opacity).toBe("1");
    expect(io.observe).toHaveBeenCalledTimes(1);
  });

  it("tracks each item of a multi-item component separately: an item added after another revealed still plays", () => {
    function Item({ id }: { id: string }) {
      const ref = useEntranceAnimation<HTMLDivElement>(
        "fade-up",
        0,
        undefined,
        id,
      );
      return <div ref={ref} data-item={id} />;
    }
    const host = document.createElement("x-entrance-grid");
    document.body.append(host);
    const shadow = host.attachShadow({ mode: "open" });
    const item = (id: string) =>
      shadow.querySelector<HTMLElement>(`[data-item="${id}"]`) as HTMLElement;
    const root = trackedRoot(shadow);
    act(() => {
      flushSync(() => root.render(<Item key="a" id="a" />));
    });
    expect(io.observe).toHaveBeenCalledTimes(1);
    io.fire();

    // A new item in the same gallery (same shadow host) starts hidden and
    // waits for its own reveal.
    act(() => {
      flushSync(() =>
        root.render(
          <>
            <Item key="a" id="a" />
            <Item key="b" id="b" />
          </>,
        ),
      );
    });
    expect(item("b").style.opacity).toBe("0");
    expect(io.observe).toHaveBeenCalledTimes(2);

    // The gallery reconnected (a fresh root, new nodes): the item that
    // already played does not replay.
    act(() => {
      root.unmount();
    });
    const again = trackedRoot(shadow);
    act(() => {
      flushSync(() => again.render(<Item key="a" id="a" />));
    });
    expect(item("a").style.opacity).toBe("1");
    expect(io.observe).toHaveBeenCalledTimes(2);
  });

  it("shows the element when there is no IntersectionObserver", () => {
    // @ts-expect-error - simulating an environment without it
    delete window.IntersectionObserver;
    const { target } = mountInHost();
    expect(target.style.opacity).toBe("1");
  });

  it("never leaves the element hidden when the animation cannot run", () => {
    motion.throws = true;
    const { target } = mountInHost();
    expect(target.style.opacity).toBe("0");
    io.fire();
    expect(target.style.opacity).toBe("");
  });
});
