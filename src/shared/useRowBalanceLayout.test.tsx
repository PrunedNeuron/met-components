import { act, render } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { useRowBalanceLayout } from "./useRowBalanceLayout";

// A controllable stand-in for the real, multi-instance ResizeObserver use
// this hook makes (one for the container, one per item - see this hook's
// own header comment) - the global mock (src/test-setup.ts) is a pure
// no-op, fine for tests that only need `.observe()` not to throw, but
// this hook's whole point is reacting to real resize callbacks. Each
// `new ResizeObserver(cb)` call is tracked as its own entry, keyed by
// whichever element it ends up observing, so a test can fire a resize for
// one specific element (the container, or a specific item) without
// affecting the others - standard practice for testing
// ResizeObserver-driven code under jsdom, which does no real layout at
// all.
type TrackedObserver = {
  callback: ResizeObserverCallback;
  element: Element | null;
  disconnect: () => void;
};
let observers: TrackedObserver[] = [];

class ControllableResizeObserver {
  private entry: TrackedObserver;
  constructor(callback: ResizeObserverCallback) {
    this.entry = { callback, element: null, disconnect: vi.fn() };
    observers.push(this.entry);
  }
  observe(el: Element): void {
    this.entry.element = el;
  }
  disconnect(): void {
    this.entry.disconnect();
    this.entry.element = null;
  }
  unobserve(): void {}
}

// Per-item measurements are coalesced through a `queueMicrotask` before
// they trigger a recompute (see useRowBalanceLayout.ts's own
// `scheduleRecompute`) - an `async act()` that itself awaits a microtask
// is what lets that queued work actually flush before this returns,
// the same way it would between two real animation frames in a browser.
async function fireResizeFor(el: Element, width: number, height: number) {
  const tracked = observers.find((o) => o.element === el);
  if (!tracked) throw new Error("no observer watching this element");
  await act(async () => {
    tracked.callback(
      [
        {
          contentRect: { width, height } as DOMRectReadOnly,
          borderBoxSize: [{ inlineSize: width, blockSize: height }],
        } as unknown as ResizeObserverEntry,
      ],
      {} as ResizeObserver,
    );
    await Promise.resolve();
  });
}

beforeEach(() => {
  observers = [];
  vi.stubGlobal("ResizeObserver", ControllableResizeObserver);
});

afterEach(() => {
  vi.unstubAllGlobals();
});

type Result = ReturnType<typeof useRowBalanceLayout>;

// A real rendered component (not renderHook) - see useJustifiedLayout.test.tsx's
// identical rationale: both containerRef and itemRef are callback refs
// only populated once React actually commits real elements.
function Harness({
  ratios,
  gap,
  onResult,
}: {
  ratios: number[];
  gap: number;
  onResult: (result: Result) => void;
}) {
  const result = useRowBalanceLayout(ratios, gap);
  onResult(result);
  return (
    <ul ref={result.containerRef} data-testid="row-container">
      {ratios.map((_, i) => (
        // biome-ignore lint/suspicious/noArrayIndexKey: a fixed-length test fixture, never reordered.
        <li key={i} ref={result.itemRef(i)} data-testid={`row-item-${i}`} />
      ))}
    </ul>
  );
}

describe("useRowBalanceLayout", () => {
  it("returns [] before the container has been measured", async () => {
    let latest: Result | undefined;
    render(<Harness ratios={[1, 1]} gap={10} onResult={(r) => (latest = r)} />);
    expect(latest?.boxes).toEqual([]);
    expect(latest?.isStacked).toBe(false);
  });

  it("computes an initial aspect-ratio-only split once the container is measured, before any item has reported its own height", async () => {
    let latest: Result | undefined;
    const { getByTestId } = render(
      <Harness ratios={[1, 1]} gap={0} onResult={(r) => (latest = r)} />,
    );

    await fireResizeFor(getByTestId("row-container"), 1000, 0);

    expect(latest?.boxes).toHaveLength(2);
    // Equal ratios, no caption yet accounted for -> an even split.
    expect(latest?.boxes[0]?.width).toBeCloseTo(500, 0);
    expect(latest?.boxes[1]?.width).toBeCloseTo(500, 0);
  });

  it("preserves each item's own aspect ratio in the initial split - a wider ratio gets a wider box", async () => {
    let latest: Result | undefined;
    const { getByTestId } = render(
      <Harness ratios={[2, 0.5]} gap={0} onResult={(r) => (latest = r)} />,
    );

    await fireResizeFor(getByTestId("row-container"), 1000, 0);

    expect(latest?.boxes[0]?.width).toBeGreaterThan(
      latest?.boxes[1]?.width ?? 0,
    );
    // width_0 / width_1 should match ratio_0 / ratio_1 = 4, since both
    // share the same (as yet caption-less) image height in this first
    // pass.
    const ratio =
      (latest?.boxes[0]?.width ?? 0) / (latest?.boxes[1]?.width ?? 1);
    expect(ratio).toBeCloseTo(4, 0);
  });

  it("accounts for gaps when splitting the container width", async () => {
    let latest: Result | undefined;
    const { getByTestId } = render(
      <Harness ratios={[1, 1]} gap={20} onResult={(r) => (latest = r)} />,
    );

    await fireResizeFor(getByTestId("row-container"), 1000, 0);

    const total =
      (latest?.boxes[0]?.width ?? 0) + (latest?.boxes[1]?.width ?? 0) + 20;
    expect(total).toBeCloseTo(1000, 0);
  });

  it("shrinks an item's own width once its measured total height reveals it has a taller caption than the others - rebalancing toward equal total figure heights", async () => {
    let latest: Result | undefined;
    const { getByTestId } = render(
      <Harness ratios={[1, 1]} gap={0} onResult={(r) => (latest = r)} />,
    );

    await fireResizeFor(getByTestId("row-container"), 1000, 0);
    const evenWidth = latest?.boxes[0]?.width ?? 0;

    // Item 0's total rendered height at its current (even-split) width is
    // its image height (width/ratio = evenWidth, since ratio=1) plus a
    // sizeable caption - item 1 has none. This simulates exactly the
    // regression case the spec describes: two items, one with a much
    // longer caption than the other.
    await fireResizeFor(getByTestId("row-item-0"), evenWidth, evenWidth + 80);
    await fireResizeFor(getByTestId("row-item-1"), evenWidth, evenWidth);

    expect(latest?.boxes[0]?.width).toBeLessThan(evenWidth);
    expect(latest?.boxes[1]?.width).toBeGreaterThan(evenWidth);
    // Still fills the row.
    const total =
      (latest?.boxes[0]?.width ?? 0) + (latest?.boxes[1]?.width ?? 0);
    expect(total).toBeCloseTo(1000, 0);
  });

  it("recomputes when the container is resized again", async () => {
    let latest: Result | undefined;
    const { getByTestId } = render(
      <Harness ratios={[1, 1]} gap={0} onResult={(r) => (latest = r)} />,
    );

    await fireResizeFor(getByTestId("row-container"), 1000, 0);
    expect(latest?.boxes[0]?.width).toBeCloseTo(500, 0);

    await fireResizeFor(getByTestId("row-container"), 400, 0);
    expect(latest?.boxes[0]?.width).toBeCloseTo(200, 0);
  });

  it("reports isStacked once the average per-item share falls below the readable-width floor", async () => {
    let latest: Result | undefined;
    const { getByTestId } = render(
      <Harness ratios={[1, 1, 1, 1]} gap={0} onResult={(r) => (latest = r)} />,
    );

    // 300px / 4 items = 75px average share - well under the floor.
    await fireResizeFor(getByTestId("row-container"), 300, 0);

    expect(latest?.isStacked).toBe(true);
    expect(latest?.boxes).toEqual([]);
  });

  it("does not report isStacked at a normal desktop container width", async () => {
    let latest: Result | undefined;
    const { getByTestId } = render(
      <Harness ratios={[1, 1, 1]} gap={10} onResult={(r) => (latest = r)} />,
    );

    await fireResizeFor(getByTestId("row-container"), 1200, 0);

    expect(latest?.isStacked).toBe(false);
    expect(latest?.boxes).toHaveLength(3);
  });

  it("re-arms the iteration budget for a later, independent measurement change after a genuinely non-converging attempt exhausts it - MAX_ITERATIONS bounds one convergence attempt, not the containerWidth/ratio combination's whole lifetime", async () => {
    let latest: Result | undefined;
    const { getByTestId } = render(
      <Harness ratios={[1, 1]} gap={0} onResult={(r) => (latest = r)} />,
    );
    const item0 = getByTestId("row-item-0");

    // The container's own first measurement is itself this hook's first
    // "write" (widths go from [] to an even split) - one convergence
    // attempt already spent.
    await fireResizeFor(getByTestId("row-container"), 1000, 0);

    // Item 0's measured height alternates wildly on every single
    // subsequent tick, so its own "non-image height" estimate - and so
    // the solved widths - never settles to a fixed point: a genuinely
    // oscillating layout, by construction. Firing this 7 more times
    // drives the iteration counter from 1 up to exactly MAX_ITERATIONS
    // (8) - each fire is itself a real write (`changed` stays true the
    // whole way), so this loop's own last iteration is the 8th write.
    for (let i = 0; i < 7; i++) {
      await fireResizeFor(item0, 0, i % 2 === 0 ? 900 : 100);
    }
    const widthsAtCap = [latest?.boxes[0]?.width, latest?.boxes[1]?.width];
    expect(widthsAtCap[0]).toBeDefined();

    // One more oscillating tick - in a real browser, this is exactly the
    // natural reflow this hook's own 8th (capping) write would itself
    // cause. Consumed as that expected echo (see `awaitingOwnWriteEchoRef`'s
    // own comment in useRowBalanceLayout.ts) rather than treated as a
    // fresh attempt - proving the budget genuinely stopped, not merely
    // "hasn't reached the wrong answer yet".
    await fireResizeFor(item0, 0, 700);
    expect(latest?.boxes[0]?.width).toBeCloseTo(widthsAtCap[0] ?? 0, 5);
    expect(latest?.boxes[1]?.width).toBeCloseTo(widthsAtCap[1] ?? 0, 5);

    // A LATER, independent measurement change - container width and
    // ratios both still unchanged - must still start a fresh convergence
    // attempt rather than being silently dropped forever just because
    // this exact containerWidth/ratio combination already burned through
    // a budget once.
    await fireResizeFor(item0, 0, 50);
    expect(latest?.boxes[0]?.width).not.toBeCloseTo(widthsAtCap[0] ?? 0, 1);
  });
});
