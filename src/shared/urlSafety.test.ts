import { describe, expect, it } from "vitest";
import cases from "../../tests/browser/fixtures/url-safety-cases.json";
import { isSafeSrcset, isSafeUrl } from "./urlSafety";

describe("isSafeUrl", () => {
  it("allows a relative URL (no scheme at all)", () => {
    expect(isSafeUrl("/media/a.png", false)).toBe(true);
    expect(isSafeUrl("a.png", false)).toBe(true);
  });

  it("allows http/https/mailto", () => {
    expect(isSafeUrl("https://example.com/a.png", false)).toBe(true);
    expect(isSafeUrl("http://example.com/a.png", false)).toBe(true);
    expect(isSafeUrl("mailto:x@example.com", false)).toBe(true);
  });

  it("rejects javascript:", () => {
    expect(isSafeUrl("javascript:alert(1)", false)).toBe(false);
  });

  it("data: is allowed only when allowData is true", () => {
    expect(isSafeUrl("data:image/png;base64,AAAA", true)).toBe(true);
    expect(isSafeUrl("data:image/png;base64,AAAA", false)).toBe(false);
  });

  it("is case-insensitive on the scheme", () => {
    expect(isSafeUrl("JavaScript:alert(1)", false)).toBe(false);
  });

  it("rejects a scheme with an embedded tab/newline/carriage-return that a browser's URL parser strips before parsing (a real reported bypass, not hypothetical)", () => {
    expect(isSafeUrl("java\nscript:alert(1)", false)).toBe(false);
    expect(isSafeUrl("java\tscript:alert(1)", false)).toBe(false);
    expect(isSafeUrl("java\r\nscript:alert(1)", false)).toBe(false);
    // A newline split anywhere in the scheme token, not just mid-word.
    expect(isSafeUrl("\njavascript:alert(1)", false)).toBe(false);
  });

  it("still allows a relative URL that happens to contain a tab/newline elsewhere", () => {
    expect(isSafeUrl("/media/a\nb.png", false)).toBe(true);
  });
});

describe("isSafeSrcset", () => {
  it("allows an ordinary multi-candidate srcset", () => {
    expect(isSafeSrcset("a.jpg 480w, b.jpg 900w")).toBe(true);
  });

  it("rejects a javascript: candidate", () => {
    expect(isSafeSrcset("javascript:alert(1) 1x")).toBe(false);
  });

  it("rejects a data: candidate (srcset policy - data: never allowed, unlike plain image-url src)", () => {
    expect(isSafeSrcset("data:image/png;base64,AAAA 1x")).toBe(false);
  });
});

// The same vectors drive the PHP plugin's isSafeUrl()/isSafeSrcset() in
// dokuwiki-plugin/metcomponents/test-syntax.php, so the two
// implementations cannot drift apart.
describe("shared PHP/browser URL-safety vectors", () => {
  it.each(cases.isSafeUrl)("isSafeUrl: $note", (c) => {
    expect(isSafeUrl(c.value, c.allowData)).toBe(c.safe);
  });

  it.each(cases.isSafeSrcset)("isSafeSrcset: $note", (c) => {
    expect(isSafeSrcset(c.value)).toBe(c.safe);
  });
});

describe("isSafeSrcset for runtime image sinks (allowData)", () => {
  it("accepts a data: image candidate, still rejecting script schemes", () => {
    const svg =
      "data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg'%3E%3C/svg%3E 400w";
    expect(isSafeSrcset(svg, true)).toBe(true);
    expect(isSafeSrcset(svg)).toBe(false);
    expect(isSafeSrcset("data:x,javascript:alert(1) 1x", true)).toBe(false);
    expect(isSafeSrcset("a.png 1x, \u0001javascript:alert(1) 2x", true)).toBe(
      false,
    );
  });
});
