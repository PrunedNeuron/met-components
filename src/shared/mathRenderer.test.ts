import { beforeEach, describe, expect, it, vi } from "vitest";

// mathRenderer.ts's whole job is dispatching to whichever engine
// mathConfig.ts's MATH_FONT selects, each reached only via a dynamic
// import() (see the file's own header comment for why - it's what keeps
// the OTHER engine's code out of a real build). Testing that dispatch
// means controlling MATH_FONT and faking out both possible import()
// targets - vi.doMock (not the hoisted vi.mock) plus vi.resetModules()
// between cases is what lets the SAME test file give mathRenderer.ts a
// different MATH_FONT each time, since a real build only ever sees one
// fixed value for the whole session.
beforeEach(() => {
  vi.resetModules();
});

describe("renderMathToHtml", () => {
  it("dispatches to KaTeX when math.font is null", async () => {
    vi.doMock("./mathConfig", () => ({ MATH_FONT: null }));
    const renderToString = vi
      .fn()
      .mockReturnValue('<span class="katex">ok</span>');
    vi.doMock("katex", () => ({ default: { renderToString } }));

    const { renderMathToHtml } = await import("./mathRenderer");
    const result = await renderMathToHtml("x^2", true);

    expect(renderToString).toHaveBeenCalledWith("x^2", {
      displayMode: true,
      throwOnError: true,
    });
    expect(result).toEqual({
      html: '<span class="katex">ok</span>',
      css: null,
      mathml: null,
    });
  });

  it("dispatches to the MathJax engine when math.font is set", async () => {
    vi.doMock("./mathConfig", () => ({ MATH_FONT: "mathjax-newcm" }));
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
