import { beforeEach, describe, expect, it, vi } from "vitest";

// mathRenderer.ts reaches the MathJax engine only via a dynamic import();
// vi.doMock plus vi.resetModules() fakes that import target per test.
beforeEach(() => {
  vi.resetModules();
});

describe("renderMathToHtml", () => {
  it("renders through the lazily loaded MathJax engine", async () => {
    const renderTexToHtml = vi.fn().mockResolvedValue({
      html: "<mjx-container>ok</mjx-container>",
      css: ".mjx-foo{}",
    });
    vi.doMock("./mathjax/engine", () => ({ renderTexToHtml }));

    const { renderMathToHtml } = await import("./mathRenderer");
    const result = await renderMathToHtml("x^2", false);

    expect(renderTexToHtml).toHaveBeenCalledWith(
      "x^2",
      false,
      undefined,
      undefined,
    );
    expect(result).toEqual({
      html: "<mjx-container>ok</mjx-container>",
      css: ".mjx-foo{}",
    });
  });
});
