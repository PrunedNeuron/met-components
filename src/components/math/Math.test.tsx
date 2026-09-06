import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
// biome-ignore lint/suspicious/noShadowRestrictedNames: see Math.tsx's own comment - deliberate, matches the public <met-math> tag.
import { Math } from "./Math";

describe("Math", () => {
  it("renders valid LaTeX to real KaTeX markup with visible rendered output", () => {
    const { container } = render(<Math tex="E = mc^2" />);
    expect(container.querySelector(".katex")).toBeInTheDocument();
    // The visually-rendered half of KaTeX's output (as opposed to the
    // hidden .katex-mathml accessibility annotation, which intentionally
    // does contain the raw source text for screen readers/copy-paste).
    expect(container.querySelector(".katex-html")).toBeInTheDocument();
  });

  it("renders inline by default and switches to block display mode via the display prop", () => {
    const { container: inline } = render(<Math tex="x" />);
    expect(inline.querySelector(".met-math--display")).not.toBeInTheDocument();

    const { container: block } = render(<Math tex="x" display />);
    expect(block.querySelector(".met-math--display")).toBeInTheDocument();
  });

  it("shows a readable error instead of crashing on invalid LaTeX", () => {
    render(<Math tex="\\frac{1}{" />);
    expect(screen.getByRole("alert")).toHaveTextContent("LaTeX error");
  });
});
