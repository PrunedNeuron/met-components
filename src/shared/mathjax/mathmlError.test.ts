import { describe, expect, it, vi } from "vitest";

// The engine module pulls in MathJax and the font loader; only the pure
// helper is under test here.
vi.mock("@mathjax/src/mjs/adaptors/browserAdaptor.js", () => ({}));
vi.mock("@mathjax/src/mjs/handlers/html.js", () => ({}));
vi.mock("@mathjax/src/mjs/input/tex.js", () => ({}));
vi.mock("@mathjax/src/mjs/input/tex/ams/AmsConfiguration.js", () => ({}));
vi.mock("@mathjax/src/mjs/input/tex/base/BaseConfiguration.js", () => ({}));
vi.mock(
  "@mathjax/src/mjs/input/tex/newcommand/NewcommandConfiguration.js",
  () => ({}),
);
vi.mock(
  "@mathjax/src/mjs/input/tex/noundefined/NoUndefinedConfiguration.js",
  () => ({}),
);
vi.mock("@mathjax/src/mjs/core/MathItem.js", () => ({ STATE: {} }));
vi.mock("@mathjax/src/mjs/core/MmlTree/SerializedMmlVisitor.js", () => ({
  SerializedMmlVisitor: class {},
}));
vi.mock("@mathjax/src/mjs/mathjax.js", () => ({ mathjax: {} }));
vi.mock("@mathjax/src/mjs/output/chtml.js", () => ({ CHTML: class {} }));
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
  it("falls back to a generic message", () => {
    expect(mathmlError("<math><merror></merror></math>")).toBe("Invalid LaTeX");
  });
});
