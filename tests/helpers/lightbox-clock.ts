import { act } from "react";
import { onTestFinished, vi } from "vitest";
import { CLOSE_ANIMATION_MS } from "../../src/shared/useLightboxState";

/** Control the timeout clock; leave animation frames and microtasks real. */
export function useLightboxClock() {
  vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
  onTestFinished(() => {
    vi.useRealTimers();
  });
}

/** Verify the state just before the deadline, then finish the real close timer. */
export async function finishLightboxClose(beforeDeadline: () => void) {
  await act(async () => {
    vi.advanceTimersByTime(CLOSE_ANIMATION_MS - 1);
  });
  beforeDeadline();
  await act(async () => {
    vi.advanceTimersByTime(1);
  });
}
