import { describe, expect, it } from "vitest";
import { looksLikeSvgDefaultObjectSize } from "./imageIntrinsicSize";

describe("looksLikeSvgDefaultObjectSize", () => {
  it("matches the exact 300x150 default-object-size fallback", () => {
    expect(looksLikeSvgDefaultObjectSize(300, 150)).toBe(true);
  });

  it("matches a wide aspect ratio letterboxed to 300 width", () => {
    // A viewBox="0 0 850 400" SVG (2.125:1) reported exactly this,
    // confirmed via Playwright - see this file's own header comment.
    expect(looksLikeSvgDefaultObjectSize(300, 141)).toBe(true);
  });

  it("matches a tall aspect ratio letterboxed to 150 height", () => {
    expect(looksLikeSvgDefaultObjectSize(75, 150)).toBe(true);
  });

  it("does not match a real image's genuine intrinsic size", () => {
    expect(looksLikeSvgDefaultObjectSize(850, 400)).toBe(false);
    expect(looksLikeSvgDefaultObjectSize(1920, 1080)).toBe(false);
    expect(looksLikeSvgDefaultObjectSize(64, 64)).toBe(false);
  });

  it("does not match zero or missing dimensions", () => {
    expect(looksLikeSvgDefaultObjectSize(0, 0)).toBe(false);
    expect(looksLikeSvgDefaultObjectSize(300, 0)).toBe(false);
  });

  it("does not match a width of exactly 300 with a height ABOVE 150", () => {
    // Real photos/icons can genuinely be 300px wide - only flag it when
    // the OTHER axis is also consistent with the letterboxing algorithm.
    expect(looksLikeSvgDefaultObjectSize(300, 300)).toBe(false);
  });
});
