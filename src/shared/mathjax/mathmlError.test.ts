import { describe, expect, it, vi } from "vitest";

// Only the pure helper is under test; the engine itself is never started.
vi.mock("./fonts", () => ({ loadMathFont: vi.fn() }));

import { mathmlError } from "./engine";

describe("mathmlError", () => {
  it("is null for valid MathML", () => {
    expect(mathmlError("<math><mi>x</mi></math>")).toBeNull();
  });
  it("extracts and unescapes the message of an merror node", () => {
    expect(
      mathmlError(
        '<math><merror data-mjx-error="Missing &quot;}&quot; &amp; more"><mtext>x</mtext></merror></math>',
      ),
    ).toBe('Missing "}" & more');
  });
  it("reports an undefined control sequence", () => {
    expect(
      mathmlError(
        '<math><mtext mathcolor="red" data-met-undefined="foo">\\foo</mtext></math>',
      ),
    ).toBe("Undefined control sequence \\foo");
  });
  it("falls back to a generic message", () => {
    expect(mathmlError("<math><merror></merror></math>")).toBe("Invalid LaTeX");
  });
});
