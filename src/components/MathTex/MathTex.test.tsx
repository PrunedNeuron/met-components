import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { MathTex } from "./MathTex";

describe("MathTex", () => {
  it("renders valid LaTeX to real KaTeX markup with visible rendered output", () => {
    const { container } = render(<MathTex tex="E = mc^2" />);
    expect(container.querySelector(".katex")).toBeInTheDocument();
    // The visually-rendered half of KaTeX's output (as opposed to the
    // hidden .katex-mathml accessibility annotation, which intentionally
    // does contain the raw source text for screen readers/copy-paste).
    expect(container.querySelector(".katex-html")).toBeInTheDocument();
  });

  it("renders inline by default and switches to block display mode via the display prop", () => {
    const { container: inline } = render(<MathTex tex="x" />);
    expect(inline.querySelector(".dw-math--display")).not.toBeInTheDocument();

    const { container: block } = render(<MathTex tex="x" display />);
    expect(block.querySelector(".dw-math--display")).toBeInTheDocument();
  });

  it("shows a readable error instead of crashing on invalid LaTeX", () => {
    render(<MathTex tex="\\frac{1}{" />);
    expect(screen.getByRole("alert")).toHaveTextContent("LaTeX error");
  });
});
