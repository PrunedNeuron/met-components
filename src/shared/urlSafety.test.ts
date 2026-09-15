import { describe, expect, it } from "vitest";
import { isSafeSrcset, isSafeUrl, validateSecurityValue } from "./urlSafety";

describe("URL safety", () => {
  it("allows ordinary and inline image URLs but rejects active schemes", () => {
    expect(isSafeUrl("/images/a.png", true)).toBe(true);
    expect(isSafeUrl("data:image/png;base64,AAAA", true)).toBe(true);
    expect(isSafeUrl("javascript:alert(1)", true)).toBe(false);
    expect(
      validateSecurityValue("data:text/html,x", "navigation-url"),
    ).toBeUndefined();
  });

  it("rejects the whole srcset for unsafe or data candidates", () => {
    expect(isSafeSrcset("a.png 1x, a@2x.png 2x")).toBe(true);
    expect(isSafeSrcset("a.png 1x, javascript:alert(1) 2x")).toBe(false);
    expect(isSafeSrcset("data:image/png;base64,AAAA 1x")).toBe(false);
  });

  it.each(["java\tscript:x", "java\nscript:x", "java\rscript:x"])(
    "rejects WHATWG-normalized scheme obfuscation in %j",
    (url) => {
      expect(new URL(url, "https://example.test").protocol).toBe("javascript:");
      expect(isSafeUrl(url, true)).toBe(false);
      expect(isSafeSrcset(`safe.png 1x, ${url} 2x`)).toBe(false);
    },
  );
});
