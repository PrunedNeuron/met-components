import { describe, expect, it } from "vitest";
import { toPlainText } from "./plainText";

describe("toPlainText", () => {
  it("returns plain text unchanged", () => {
    expect(toPlainText("Just some text")).toBe("Just some text");
  });

  it("returns an empty string for an empty/falsy input", () => {
    expect(toPlainText("")).toBe("");
  });

  it("strips a single tag, keeping its text content", () => {
    expect(toPlainText("<strong>Bold</strong>")).toBe("Bold");
  });

  it("strips nested tags, keeping only the text", () => {
    expect(
      toPlainText(
        "See <a href='https://example.com'>this <em>paper</em></a> for details.",
      ),
    ).toBe("See this paper for details.");
  });

  it("decodes named HTML entities", () => {
    expect(toPlainText("Fish &amp; chips")).toBe("Fish & chips");
  });

  it("decodes numeric HTML entities", () => {
    expect(toPlainText("It&#39;s here")).toBe("It's here");
  });

  it("turns <br> into a space rather than mashing adjacent words together", () => {
    expect(toPlainText("Line one<br>Line two")).toBe("Line one Line two");
  });

  it("handles self-closing and uppercase <br> variants the same way", () => {
    expect(toPlainText("Line one<br/>Line two")).toBe("Line one Line two");
    expect(toPlainText("Line one<br />Line two")).toBe("Line one Line two");
    expect(toPlainText("Line one<BR>Line two")).toBe("Line one Line two");
  });

  it("collapses multiple whitespace/newlines into single spaces", () => {
    expect(toPlainText("a   b\n\n  c")).toBe("a b c");
  });

  it("trims leading/trailing whitespace produced by the markup", () => {
    expect(toPlainText("<p>  padded  </p>")).toBe("padded");
  });

  it("strips a script tag's markup, since only textContent is ever read back - never rendered live", () => {
    expect(toPlainText("<script>alert(1)</script>hello")).toBe("hello");
  });
});

describe("toPlainText edge cases", () => {
  it("drops style bodies and comments", () => {
    expect(toPlainText("<style>p{}</style>a<!-- x -->b")).toBe("ab");
  });

  it("keeps encoded markup as literal text instead of re-parsing it", () => {
    expect(toPlainText("&lt;img src=x onerror=alert(1)&gt;")).toBe(
      "<img src=x onerror=alert(1)>",
    );
  });

  it("decodes numeric and named HTML entities", () => {
    expect(toPlainText("caf&#xE9; &eacute; &mdash; &middot;")).toBe(
      "café é — ·",
    );
  });

  it("does not need a DOM", () => {
    expect(toPlainText("a < b and c > d")).toBe("a < b and c > d");
  });
});

describe("toPlainText with rich-text captions", () => {
  it("keeps the words of links, icons and inline formatting", () => {
    expect(
      toPlainText(
        '<a href="/x">Link</a> &amp; <em>it</em> x<sup>2</sup> <i class="fa fa-x"></i>Icon',
      ),
    ).toBe("Link & it x2 Icon");
  });

  it("handles a '>' inside a quoted attribute value", () => {
    expect(toPlainText("<span title='a>b'>t</span>")).toBe("t");
  });
});

describe("toPlainText tokenizer edge cases", () => {
  it("keeps a '<' that does not start a tag", () => {
    expect(toPlainText("<3 you, a < b")).toBe("<3 you, a < b");
  });

  it("drops an empty end tag and an unterminated comment", () => {
    expect(toPlainText("a</>b<!-- open")).toBe("ab");
  });

  it("does not let fragments join into a tag", () => {
    expect(toPlainText("<<b>script>x")).toBe("<script>x");
  });
});
