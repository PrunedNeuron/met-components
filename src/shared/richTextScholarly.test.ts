import { describe, expect, it } from "vitest";
import { sanitizeRichText } from "./richTextCore";

describe("sanitizeRichText: scholarly elements in captions", () => {
  it("keeps a citation and a cross-reference with their validated attributes", () => {
    const html = sanitizeRichText(
      'See <met-cite ref="chen2021 frech2017" mode="narrative" postnote="p. 3"></met-cite> and <met-xref target="fig-1" format="short"></met-xref>.',
    );
    expect(html).toContain(
      '<met-cite ref="chen2021 frech2017" mode="narrative" postnote="p. 3"></met-cite>',
    );
    expect(html).toContain(
      '<met-xref target="fig-1" format="short"></met-xref>',
    );
  });

  it("drops event handlers, unknown attributes and malformed values", () => {
    const html = sanitizeRichText(
      '<met-cite ref="x" onclick="alert(1)" style="color:red" mode="evil" scope="a b" text="<b>no</b>"></met-cite>',
    );
    expect(html).toBe('<met-cite ref="x"></met-cite>');
  });

  it("rejects an injected id list and a javascript target", () => {
    expect(
      sanitizeRichText(
        '<met-cite ref="x&quot;><img src=x onerror=alert(1)>"></met-cite>',
      ),
    ).toBe("<met-cite></met-cite>");
    expect(
      sanitizeRichText('<met-xref target="javascript:alert(1)"></met-xref>'),
    ).toBe("<met-xref></met-xref>");
  });

  it("does not let scholarly attributes leak onto ordinary elements", () => {
    expect(sanitizeRichText('<span ref="x" mode="narrative">a</span>')).toBe(
      "<span>a</span>",
    );
    expect(
      sanitizeRichText('<a href="https://x.org" target="_blank">a</a>'),
    ).toContain('target="_blank"');
  });

  it("marks a mirror's citations, so a lightbox copy is never counted", () => {
    expect(
      sanitizeRichText('<met-cite ref="x"></met-cite>', { mirror: true }),
    ).toBe(
      '<met-cite ref="x" data-met-cite-instance="mirror" preview="false"></met-cite>',
    );
    expect(sanitizeRichText('<met-cite ref="x"></met-cite>')).toBe(
      '<met-cite ref="x"></met-cite>',
    );
  });

  it("survives unbalanced markup", () => {
    expect(sanitizeRichText('<met-cite ref="x">broken <i>text')).toBe(
      '<met-cite ref="x">broken <i>text</i></met-cite>',
    );
  });
});
