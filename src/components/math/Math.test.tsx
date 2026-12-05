import { render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { renderMathToHtml } from "../../shared/mathRenderer";
// biome-ignore lint/suspicious/noShadowRestrictedNames: see Math.tsx's own comment - deliberate, matches the public <met-math> tag.
import { Math } from "./Math";

// Math.tsx's own job is the loading/ready/error state machine around
// whichever math engine build.config.yaml's math.font selects - NOT
// re-verifying that engine's actual rendering correctness, which needs a
// real DOM/CSSOM/font-loading environment jsdom doesn't meaningfully
// provide (especially true for MathJax - see docs/ARCHITECTURE.md §4).
// mathRenderer.ts's own dispatch-by-engine logic is covered in
// mathRenderer.test.ts; real rendered output for both engines is verified
// via Playwright. Mocking the renderer here keeps this file fast,
// hermetic, and focused on what it actually owns.
vi.mock("../../shared/mathRenderer", () => ({
  renderMathToHtml: vi.fn(),
}));

const mockRenderMathToHtml = vi.mocked(renderMathToHtml);

afterEach(() => {
  mockRenderMathToHtml.mockReset();
});

describe("Math", () => {
  it("renders the engine's resolved HTML once its promise settles", async () => {
    mockRenderMathToHtml.mockResolvedValue({
      html: '<span class="katex">x squared</span>',
      css: null,
      mathml: null,
    });

    const { container } = render(<Math tex="x^2" />);
    expect(mockRenderMathToHtml).toHaveBeenCalledWith("x^2", false);

    await waitFor(() => {
      expect(container.querySelector(".katex")).toBeInTheDocument();
    });
  });

  it("renders inline by default and switches to block display mode via the display prop", async () => {
    mockRenderMathToHtml.mockResolvedValue({
      html: "x",
      css: null,
      mathml: null,
    });

    const { container: inline } = render(<Math tex="x" />);
    await waitFor(() =>
      expect(mockRenderMathToHtml).toHaveBeenCalledWith("x", false),
    );
    expect(inline.querySelector(".met-math--display")).not.toBeInTheDocument();

    mockRenderMathToHtml.mockClear();
    const { container: block } = render(<Math tex="x" display />);
    await waitFor(() =>
      expect(mockRenderMathToHtml).toHaveBeenCalledWith("x", true),
    );
    expect(block.querySelector(".met-math--display")).toBeInTheDocument();
  });

  it("shows a readable error instead of crashing when the engine rejects", async () => {
    mockRenderMathToHtml.mockRejectedValue(
      new Error("Expected 'EOF', got '}'"),
    );

    render(<Math tex="\\frac{1}{" />);

    await waitFor(() => {
      expect(screen.getByRole("alert")).toHaveTextContent("LaTeX error");
    });
    expect(screen.getByRole("alert")).toHaveTextContent(
      "Expected 'EOF', got '}'",
    );
  });

  it("dispatches met-math-error on the host element when the engine rejects (the container prop the custom-element adapter injects)", async () => {
    mockRenderMathToHtml.mockRejectedValue(new Error("Missing close brace"));

    const host = document.createElement("div");
    const shadow = host.attachShadow({ mode: "open" });
    document.body.appendChild(host);
    const handler = vi.fn();
    host.addEventListener("met-math-error", handler);

    render(<Math tex="\\frac{1}{" container={shadow} />, {
      container: shadow as unknown as HTMLElement,
    });

    await waitFor(() => {
      expect(handler).toHaveBeenCalledTimes(1);
    });
    const event = handler.mock.calls[0]?.[0] as CustomEvent;
    expect(event.detail).toEqual({
      message: "Missing close brace",
    });
    host.remove();
  });

  it("never throws when container isn't provided - the plain-React-component case", async () => {
    mockRenderMathToHtml.mockRejectedValue(new Error("boom"));
    render(<Math tex="\\frac{1}{" />);
    await waitFor(() => {
      expect(screen.getByRole("alert")).toBeInTheDocument();
    });
  });
});
