import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { AutoplayGovernor } from "./autoplay";

let io: { cb: IntersectionObserverCallback; disconnected: boolean } | null;
let reduced = false;

beforeEach(() => {
  vi.useFakeTimers();
  reduced = false;
  io = null;
  vi.stubGlobal(
    "IntersectionObserver",
    class {
      constructor(cb: IntersectionObserverCallback) {
        io = { cb, disconnected: false };
      }
      observe() {}
      unobserve() {}
      disconnect() {
        if (io) io.disconnected = true;
      }
    },
  );
  vi.stubGlobal("matchMedia", () => ({
    get matches() {
      return reduced;
    },
    addEventListener() {},
    removeEventListener() {},
  }));
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

function setup(delay = 1000) {
  const host = document.createElement("div");
  const button = document.createElement("button");
  button.setAttribute("data-met-slider-play", "");
  host.append(button);
  document.body.append(host);
  const calls = { due: 0, running: [] as boolean[], stopped: [] as boolean[] };
  const gov = new AutoplayGovernor({
    host,
    delay: () => delay,
    onDue: () => {
      calls.due++;
    },
    onRunning: (r) => calls.running.push(r),
    onStopped: (s) => calls.stopped.push(s),
  });
  gov.connect();
  gov.setWanted(true);
  return { host, button, gov, calls };
}

describe("AutoplayGovernor", () => {
  it("fires after the delay and keeps going while running", () => {
    const { gov, calls } = setup();
    expect(gov.running).toBe(true);
    vi.advanceTimersByTime(999);
    expect(calls.due).toBe(0);
    vi.advanceTimersByTime(1);
    expect(calls.due).toBe(1);
    vi.advanceTimersByTime(1000);
    expect(calls.due).toBe(2);
  });

  it("pauses on hover and resumes with the time that was left", () => {
    const { host, gov, calls } = setup();
    vi.advanceTimersByTime(600);
    host.dispatchEvent(
      Object.assign(new Event("pointerenter"), { pointerType: "mouse" }),
    );
    expect(gov.running).toBe(false);
    vi.advanceTimersByTime(5000);
    expect(calls.due).toBe(0);
    host.dispatchEvent(new Event("pointerleave"));
    expect(gov.running).toBe(true);
    vi.advanceTimersByTime(399);
    expect(calls.due).toBe(0);
    vi.advanceTimersByTime(1);
    expect(calls.due).toBe(1);
  });

  it("a touch holds it while the finger is down", () => {
    const { host, gov } = setup();
    host.dispatchEvent(new Event("touchstart"));
    expect(gov.running).toBe(false);
    host.dispatchEvent(new Event("touchend"));
    expect(gov.running).toBe(true);
  });

  it("stays stopped until play is pressed once the reader has paused it", () => {
    const { gov, host, calls } = setup();
    gov.toggle();
    expect(gov.stopped).toBe(true);
    expect(gov.running).toBe(false);
    host.dispatchEvent(new Event("pointerleave"));
    document.dispatchEvent(new Event("visibilitychange"));
    vi.advanceTimersByTime(10_000);
    expect(calls.due).toBe(0);
    gov.toggle();
    expect(gov.running).toBe(true);
    expect(calls.stopped).toEqual([true, false]);
  });

  it("is off while the slider is off screen, and back when it returns", () => {
    const { gov } = setup();
    io?.cb(
      [{ isIntersecting: false } as IntersectionObserverEntry],
      {} as IntersectionObserver,
    );
    expect(gov.running).toBe(false);
    io?.cb(
      [{ isIntersecting: true } as IntersectionObserverEntry],
      {} as IntersectionObserver,
    );
    expect(gov.running).toBe(true);
  });

  it("never runs under reduced motion", () => {
    reduced = true;
    const { gov, calls } = setup();
    expect(gov.available).toBe(false);
    expect(gov.running).toBe(false);
    vi.advanceTimersByTime(10_000);
    expect(calls.due).toBe(0);
  });

  it("restart() makes the next slide a full delay away", () => {
    const { gov, calls } = setup();
    vi.advanceTimersByTime(800);
    gov.restart();
    vi.advanceTimersByTime(800);
    expect(calls.due).toBe(0);
    vi.advanceTimersByTime(200);
    expect(calls.due).toBe(1);
  });

  it("disconnect clears its timer and observer", () => {
    const { gov, calls } = setup();
    gov.disconnect();
    expect(io?.disconnected).toBe(true);
    expect(vi.getTimerCount()).toBe(0);
    vi.advanceTimersByTime(5000);
    expect(calls.due).toBe(0);
  });
});
