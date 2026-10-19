import { afterEach, describe, expect, it, vi } from "vitest";

afterEach(() => {
  vi.doUnmock("katex/dist/katex.min.css?inline");
  vi.resetModules();
});

describe("loadKatexCss", () => {
  it("retries after a failed load instead of caching the failure", async () => {
    let attempts = 0;
    vi.doMock("katex/dist/katex.min.css?inline", () => {
      attempts++;
      if (attempts === 1) throw new Error("chunk failed");
      return { default: ".katex{}" };
    });
    const { loadKatexCss } = await import("./katexStyles");
    await expect(loadKatexCss()).rejects.toThrow();
    await expect(loadKatexCss()).resolves.toBe(".katex{}");
  });
});
