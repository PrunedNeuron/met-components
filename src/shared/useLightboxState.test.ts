import { act, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { CLOSE_ANIMATION_MS, useLightboxState } from "./useLightboxState";

beforeEach(() => vi.useFakeTimers());
afterEach(() => vi.useRealTimers());

describe("useLightboxState", () => {
  it("finishes closing on time even when the parent re-renders with new callbacks mid-close", () => {
    const closes: number[] = [];
    const { result, rerender } = renderHook(
      ({ tick }: { tick: number }) =>
        useLightboxState(undefined, (i) => closes.push(i + tick * 0)),
      { initialProps: { tick: 0 } },
    );
    act(() => result.current.open(2));
    const { open, close, goTo } = result.current;
    act(() => result.current.close());
    act(() => vi.advanceTimersByTime(CLOSE_ANIMATION_MS - 100));
    rerender({ tick: 1 });
    act(() => vi.advanceTimersByTime(100));
    expect(result.current.index).toBeNull();
    expect(closes).toEqual([2]);
    // Stable identities across renders.
    expect(result.current.open).toBe(open);
    expect(result.current.close).toBe(close);
    expect(result.current.goTo).toBe(goTo);
  });
});
