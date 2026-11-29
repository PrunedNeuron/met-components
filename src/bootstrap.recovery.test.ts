import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

// Each import of the mocked entry runs this factory again, so it can fail
// a chosen number of times before succeeding. Registered per test (doMock)
// so no evaluation is cached across tests.
const chunk = { attempts: 0, failures: 0 };
function mockEntry(): void {
  vi.doMock("./entries/met-figure.ts", () => {
    chunk.attempts++;
    if (chunk.attempts <= chunk.failures) {
      throw new Error("Failed to fetch dynamically imported module");
    }
    return {};
  });
}

class NoopMutationObserver {
  observe(): void {}
  disconnect(): void {}
}

async function settle(): Promise<void> {
  for (let i = 0; i < 10; i++) await Promise.resolve();
  await vi.advanceTimersByTimeAsync(0);
}

beforeEach(() => {
  chunk.attempts = 0;
  chunk.failures = 0;
  window.__MET_COMPONENTS_CONFIG_URL__ = undefined;
  document.body.innerHTML = "";
  vi.stubGlobal("MutationObserver", NoopMutationObserver);
  vi.useFakeTimers();
  vi.resetModules();
  mockEntry();
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  document.body.innerHTML = "";
});

describe("bootstrap.ts - failed component chunk loads", () => {
  it("retries a failed chunk with backoff and recovers", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    chunk.failures = 2;
    document.body.appendChild(document.createElement("met-figure"));
    await import("./bootstrap");
    await settle();
    expect(chunk.attempts).toBe(1);
    expect(warn).toHaveBeenCalledWith(
      expect.stringContaining("retrying in 1s"),
    );

    await vi.advanceTimersByTimeAsync(999);
    expect(chunk.attempts).toBe(1);
    await vi.advanceTimersByTimeAsync(1);
    await settle();
    expect(chunk.attempts).toBe(2);

    await vi.advanceTimersByTimeAsync(5000);
    await settle();
    expect(chunk.attempts).toBe(3);
  });

  it("gives up after a bounded number of attempts, with one clear error", async () => {
    vi.spyOn(console, "warn").mockImplementation(() => {});
    const error = vi.spyOn(console, "error").mockImplementation(() => {});
    chunk.failures = Number.POSITIVE_INFINITY;
    document.body.appendChild(document.createElement("met-figure"));
    await import("./bootstrap");
    await settle();
    await vi.advanceTimersByTimeAsync(60_000);
    await settle();
    expect(chunk.attempts).toBe(3);
    expect(error).toHaveBeenCalledTimes(1);
    expect(error).toHaveBeenCalledWith(
      expect.stringContaining("could not load <met-figure> after 3 attempts"),
    );
    await vi.advanceTimersByTimeAsync(600_000);
    expect(chunk.attempts).toBe(3);
  });

  it("marks the elements it gave up on, so their server-rendered text and links become reachable (fallback.css)", async () => {
    vi.spyOn(console, "warn").mockImplementation(() => {});
    vi.spyOn(console, "error").mockImplementation(() => {});
    chunk.failures = Number.POSITIVE_INFINITY;
    const figure = document.createElement("met-figure");
    document.body.appendChild(figure);
    await import("./bootstrap");
    await settle();
    await vi.advanceTimersByTimeAsync(5_000);
    await settle();
    expect(figure.hasAttribute("data-met-unenhanced")).toBe(false);
    await vi.advanceTimersByTimeAsync(60_000);
    await settle();
    expect(figure.hasAttribute("data-met-unenhanced")).toBe(true);
  });

  it("waits for a new element when the failed one is gone by retry time", async () => {
    vi.spyOn(console, "warn").mockImplementation(() => {});
    chunk.failures = 1;
    const figure = document.createElement("met-figure");
    document.body.appendChild(figure);
    await import("./bootstrap");
    await settle();
    figure.remove();
    await vi.advanceTimersByTimeAsync(1000);
    await settle();
    expect(chunk.attempts).toBe(1);
  });
});
