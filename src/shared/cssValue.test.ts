import { describe, expect, it } from "vitest";
import { parseAspectRatio, toColor } from "./cssValue";

describe("toColor", () => {
  it("keeps valid colors and drops everything else", () => {
    expect(toColor(" #fff ")).toBe("#fff");
    expect(toColor("rgb(1 2 3 / 50%)")).toBe("rgb(1 2 3 / 50%)");
    expect(toColor("")).toBeNull();
    expect(toColor(undefined)).toBeNull();
    expect(toColor("red; background: url(x)")).toBeNull();
  });
});

describe("parseAspectRatio", () => {
  it("reads slash, colon, space and plain forms", () => {
    expect(parseAspectRatio("16/9")).toBeCloseTo(16 / 9);
    expect(parseAspectRatio("4:3")).toBeCloseTo(4 / 3);
    expect(parseAspectRatio("2 1")).toBe(2);
    expect(parseAspectRatio("1.5")).toBe(1.5);
  });
  it("is NaN for anything unreadable", () => {
    expect(parseAspectRatio("wide")).toBeNaN();
    expect(parseAspectRatio("1/0")).toBeNaN();
    expect(parseAspectRatio(undefined)).toBeNaN();
    expect(parseAspectRatio("0")).toBeNaN();
  });
});
