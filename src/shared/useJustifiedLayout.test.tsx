import { act, render } from "@testing-library/react";
import { useEffect, useState } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { useJustifiedLayout } from "./useJustifiedLayout";

// The global ResizeObserver mock (src/test-setup.ts) is a pure no-op -
// fine for tests that only need `.observe()` not to throw, but this
// hook's whole point is reacting to a real resize callback, so these
// tests install a controllable stand-in that captures the callback for
// manual invocation, standard practice for testing ResizeObserver-driven
// code under jsdom (which does no real layout at all).
let resizeCallback: ResizeObserverCallback | null = null;
let observedElements: Element[] = [];
let disconnectSpy: () => void;

class ControllableResizeObserver {
  constructor(callback: ResizeObserverCallback) {
    resizeCallback = callback;
  }
  observe(el: Element): void {
    observedElements.push(el);
  }
  disconnect(): void {
    disconnectSpy();
  }
  unobserve(): void {}
}

function fireResize(width: number) {
  act(() => {
    resizeCallback?.(
      [
        {
          contentRect: { width } as DOMRectReadOnly,
          borderBoxSize: [{ inlineSize: width, blockSize: 0 }],
        } as unknown as ResizeObserverEntry,
      ],
      {} as ResizeObserver,
    );
  });
}

beforeEach(() => {
  resizeCallback = null;
  observedElements = [];
  disconnectSpy = vi.fn();
  vi.stubGlobal("ResizeObserver", ControllableResizeObserver);
});

afterEach(() => {
  vi.unstubAllGlobals();
});

// A real rendered component (not renderHook) - the hook attaches its
// ResizeObserver via a `useLayoutEffect` reading `containerRef.current`,
// which is only ever populated once React actually commits a real
// element with `ref={containerRef}` - renderHook alone never renders
// any DOM at all, so it can't exercise this path.
function Harness({
  ratios,
  targetRowHeight,
  gap,
  onLayout,
}: {
  ratios: number[];
  targetRowHeight: number;
  gap: number;
  onLayout: (rows: ReturnType<typeof useJustifiedLayout>["rows"]) => void;
}) {
  const { containerRef, rows } = useJustifiedLayout(
    ratios,
    targetRowHeight,
    gap,
  );
  onLayout(rows);
  return <div ref={containerRef} data-testid="justified-container" />;
}

describe("useJustifiedLayout", () => {
  it("returns [] before any resize has been observed", () => {
    let latestRows: unknown[] = [];
    render(
      <Harness
        ratios={[1, 1, 1]}
        targetRowHeight={200}
        gap={10}
        onLayout={(rows) => {
          latestRows = rows;
        }}
      />,
    );
    expect(latestRows).toEqual([]);
  });

  it("observes the attached container element", () => {
    const { getByTestId } = render(
      <Harness
        ratios={[1, 1]}
        targetRowHeight={200}
        gap={0}
        onLayout={() => {}}
      />,
    );
    expect(observedElements).toContain(getByTestId("justified-container"));
  });

  it("computes rows once a resize reports a real width", () => {
    let latestRows: ReturnType<typeof useJustifiedLayout>["rows"] = [];
    render(
      <Harness
        ratios={[1, 1, 1, 1, 1]}
        targetRowHeight={200}
        gap={0}
        onLayout={(rows) => {
          latestRows = rows;
        }}
      />,
    );

    fireResize(1000);

    expect(latestRows.flat()).toHaveLength(5);
    expect(latestRows.every((row) => row.every((box) => box.width > 0))).toBe(
      true,
    );
  });

  it("recomputes rows when the observed width changes again", () => {
    let latestRows: ReturnType<typeof useJustifiedLayout>["rows"] = [];
    render(
      <Harness
        ratios={[1, 1, 1, 1, 1]}
        targetRowHeight={200}
        gap={0}
        onLayout={(rows) => {
          latestRows = rows;
        }}
      />,
    );

    fireResize(1000);
    const rowsAtWide = latestRows;

    fireResize(200);
    const rowsAtNarrow = latestRows;

    // A much narrower container fits far fewer 1:1 items per row at the
    // same target height, so it needs more rows for the same 5 items.
    expect(rowsAtNarrow.length).toBeGreaterThan(rowsAtWide.length);
  });

  it("disconnects the observer on unmount", () => {
    const { unmount } = render(
      <Harness
        ratios={[1, 1]}
        targetRowHeight={200}
        gap={0}
        onLayout={() => {}}
      />,
    );

    unmount();

    expect(disconnectSpy).toHaveBeenCalled();
  });

  it("still attaches correctly when the container element only appears on a later render, not the first (regression test)", () => {
    // A callback ref, not a plain useRef+useLayoutEffect([]) pair, is
    // exactly what makes this work - see this hook's own comment on why:
    // FigureGrid's own slotted-composition mode renders its "no images
    // provided" error state (no <ul> at all) on the very first commit,
    // with the real container only appearing once useFigureChildren
    // detects its children on a later render. A one-time effect reading
    // containerRef.current would permanently miss an element that wasn't
    // there yet on mount.
    function LateHarness({
      onLayout,
    }: {
      onLayout: (rows: ReturnType<typeof useJustifiedLayout>["rows"]) => void;
    }) {
      const [ready, setReady] = useState(false);
      const { containerRef, rows } = useJustifiedLayout([1, 1, 1], 200, 0);
      onLayout(rows);
      useEffect(() => {
        setReady(true);
      }, []);
      if (!ready) return <div data-testid="not-ready" />;
      return <div ref={containerRef} data-testid="justified-container" />;
    }

    let latestRows: ReturnType<typeof useJustifiedLayout>["rows"] = [];
    render(
      <LateHarness
        onLayout={(rows) => {
          latestRows = rows;
        }}
      />,
    );

    expect(observedElements.length).toBeGreaterThan(0);

    fireResize(900);
    expect(latestRows.flat()).toHaveLength(3);
  });
});

describe("useJustifiedLayout memoization", () => {
  it("reuses the layout for a re-render with equal ratios, recomputing on real changes", () => {
    const seen: ReturnType<typeof useJustifiedLayout>["rows"][] = [];
    const onLayout = (rows: (typeof seen)[number]) => seen.push(rows);
    const { rerender } = render(
      <Harness
        ratios={[1, 2]}
        targetRowHeight={200}
        gap={10}
        onLayout={onLayout}
      />,
    );
    fireResize(800);
    const computed = seen.at(-1);
    expect(computed?.length).toBeGreaterThan(0);

    rerender(
      <Harness
        ratios={[1, 2]}
        targetRowHeight={200}
        gap={10}
        onLayout={onLayout}
      />,
    );
    expect(seen.at(-1)).toBe(computed);

    rerender(
      <Harness
        ratios={[1, 3]}
        targetRowHeight={200}
        gap={10}
        onLayout={onLayout}
      />,
    );
    expect(seen.at(-1)).not.toBe(computed);
  });
});
