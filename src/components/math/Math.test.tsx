import { render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { renderMathToHtml } from "../../shared/mathRenderer";
// biome-ignore lint/suspicious/noShadowRestrictedNames: see Math.tsx's own comment - deliberate, matches the public <met-math> tag.
import { Math, texWithEquationOptions } from "./Math";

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
      html: '<mjx-container class="test-math">x squared</mjx-container>',
      css: null,
      mathml: null,
    });

    const { container } = render(<Math tex="x^2" />);
    expect(mockRenderMathToHtml).toHaveBeenCalledWith(
      "x^2",
      false,
      undefined,
      undefined,
    );

    await waitFor(() => {
      expect(container.querySelector(".test-math")).toBeInTheDocument();
    });
  });

  it("keeps the current rendering until the next one is ready", async () => {
    const result = (html: string) => ({ html, css: null, mathml: null });
    mockRenderMathToHtml.mockResolvedValueOnce(result("first"));
    const { container, rerender } = render(<Math tex="a" />);
    await waitFor(() => expect(container).toHaveTextContent("first"));

    let finish = (_: ReturnType<typeof result>) => {};
    mockRenderMathToHtml.mockReturnValueOnce(
      new Promise((resolve) => {
        finish = resolve;
      }),
    );
    rerender(<Math tex="b" />);
    expect(container).toHaveTextContent("first");
    finish(result("second"));
    await waitFor(() => expect(container).toHaveTextContent("second"));
  });

  it("renders inline by default and switches to block display mode via the display prop", async () => {
    mockRenderMathToHtml.mockResolvedValue({
      html: "x",
      css: null,
      mathml: null,
    });

    const { container: inline } = render(<Math tex="x" />);
    await waitFor(() =>
      expect(mockRenderMathToHtml).toHaveBeenCalledWith(
        "x",
        false,
        undefined,
        undefined,
      ),
    );
    expect(inline.querySelector(".met-math--display")).not.toBeInTheDocument();

    mockRenderMathToHtml.mockClear();
    const { container: block } = render(<Math tex="x" display />);
    await waitFor(() =>
      expect(mockRenderMathToHtml).toHaveBeenCalledWith(
        "x",
        true,
        undefined,
        undefined,
      ),
    );
    expect(block.querySelector(".met-math--display")).toBeInTheDocument();
  });

  it("passes align to the engine as a display placement", async () => {
    mockRenderMathToHtml.mockResolvedValue({
      html: "",
      css: null,
      mathml: null,
    });
    render(<Math tex="a" display align="start" />);
    render(<Math tex="b" display align="end" />);
    render(<Math tex="c" display align="center" />);
    render(<Math tex="d" align="start" />);
    await waitFor(() => expect(mockRenderMathToHtml).toHaveBeenCalledTimes(4));
    expect(mockRenderMathToHtml).toHaveBeenCalledWith(
      "a",
      true,
      undefined,
      "left",
    );
    expect(mockRenderMathToHtml).toHaveBeenCalledWith(
      "b",
      true,
      undefined,
      "right",
    );
    expect(mockRenderMathToHtml).toHaveBeenCalledWith(
      "c",
      true,
      undefined,
      undefined,
    );
    // Inline math has no placement.
    expect(mockRenderMathToHtml).toHaveBeenCalledWith(
      "d",
      false,
      undefined,
      undefined,
    );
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

describe("texWithEquationOptions", () => {
  it("appends a tag safely and only to display math", () => {
    expect(texWithEquationOptions("x", false, "1", undefined)).toBe("x");
    expect(texWithEquationOptions("x", true, "1", undefined)).toBe(
      "x\n\\tag{1}",
    );
    // A trailing comment or unpaired backslash can't swallow the tag.
    expect(texWithEquationOptions("x % note", true, "2", undefined)).toBe(
      "x % note\n\\tag{2}",
    );
    expect(texWithEquationOptions("x \\", true, "3", undefined)).toBe(
      "x \n\\tag{3}",
    );
    expect(texWithEquationOptions("x \\\\", true, "3", undefined)).toBe(
      "x \\\\\n\\tag{3}",
    );
    // Never a second \tag; TeX specials are stripped from the label.
    expect(texWithEquationOptions("x \\tag{a}", true, "b", undefined)).toBe(
      "x \\tag{a}",
    );
    expect(texWithEquationOptions("x", true, "}\\x{", undefined)).toBe(
      "x\n\\tag{x}",
    );
  });

  it("numbered=false stars numbered environments", () => {
    expect(
      texWithEquationOptions(
        "\\begin{align}a\\\\b\\end{align}",
        true,
        undefined,
        false,
      ),
    ).toBe("\\begin{align*}a\\\\b\\end{align*}");
  });

  it("numbered=true wraps plain display math in an equation environment", () => {
    expect(texWithEquationOptions("x=1", true, undefined, true)).toBe(
      "\\begin{equation}x=1\n\\end{equation}",
    );
    expect(
      texWithEquationOptions(
        "\\begin{align}a\\end{align}",
        true,
        undefined,
        true,
      ),
    ).toBe("\\begin{align}a\\end{align}");
  });
});
