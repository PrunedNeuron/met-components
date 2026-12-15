import { render } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { mightContainMath } from "./mathDetect";
import { useCaptionHtml } from "./useCaptionHtml";

function Harness({
  title,
  caption,
  onHtml,
}: {
  title?: string;
  caption?: string;
  onHtml: (html: string) => void;
}) {
  onHtml(useCaptionHtml(title, caption, "default"));
  return null;
}

describe("useCaptionHtml", () => {
  it("combines title and caption into sanitized HTML, matching buildCaptionHtml", () => {
    let html = "";
    render(
      <Harness title="Fig 1" caption="a plot" onHtml={(h) => (html = h)} />,
    );
    expect(html).toBe("<strong>Fig 1</strong>: a plot");
  });

  it("returns an empty string when neither title nor caption is given", () => {
    let html = "not-empty";
    render(<Harness onHtml={(h) => (html = h)} />);
    expect(html).toBe("");
  });

  it("strips disallowed tags via sanitization, matching sanitizeRichText", () => {
    let html = "";
    render(
      <Harness
        caption="<script>alert(1)</script>safe text"
        onHtml={(h) => (html = h)}
      />,
    );
    expect(html).not.toContain("<script>");
    expect(html).toContain("safe text");
  });
});

describe("mightContainMath", () => {
  it("detects $...$ delimiters", () => {
    expect(mightContainMath("energy is $E=mc^2$")).toBe(true);
  });
  it("detects \\( and \\[ delimiters", () => {
    expect(mightContainMath("see \\(x^2\\)")).toBe(true);
    expect(mightContainMath("see \\[x^2\\]")).toBe(true);
  });
  it("is false for plain text with no math delimiters", () => {
    expect(mightContainMath("just a plain caption")).toBe(false);
  });
});
