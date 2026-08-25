import { describe, expect, it } from "vitest";
import { isNonNegative, isPositive, makeVarSetter } from "./cssVars";

describe("makeVarSetter", () => {
  it("writes the value onto the style object when defined", () => {
    const style: Record<string, string> = {};
    const setVar = makeVarSetter(style);
    setVar("--foo", "10px");
    expect(style["--foo"]).toBe("10px");
  });

  it("omits the property entirely when value is undefined", () => {
    const style: Record<string, string> = {};
    const setVar = makeVarSetter(style);
    setVar("--foo", undefined);
    expect("--foo" in style).toBe(false);
  });
});

describe("isPositive", () => {
  it("is true for a positive finite number", () => {
    expect(isPositive(5)).toBe(true);
    expect(isPositive(0.1)).toBe(true);
  });
  it("is false for zero - the 'not set' convention for width-like props", () => {
    expect(isPositive(0)).toBe(false);
  });
  it("is false for negative, NaN, Infinity, and undefined", () => {
    expect(isPositive(-1)).toBe(false);
    expect(isPositive(Number.NaN)).toBe(false);
    expect(isPositive(Number.POSITIVE_INFINITY)).toBe(false);
    expect(isPositive(undefined)).toBe(false);
  });
});

describe("isNonNegative", () => {
  it("is true for zero, unlike isPositive - the convention for props like radius where 0 is meaningful", () => {
    expect(isNonNegative(0)).toBe(true);
  });
  it("is true for any positive finite number", () => {
    expect(isNonNegative(5)).toBe(true);
  });
  it("is false for negative, NaN, Infinity, and undefined", () => {
    expect(isNonNegative(-1)).toBe(false);
    expect(isNonNegative(Number.NaN)).toBe(false);
    expect(isNonNegative(Number.POSITIVE_INFINITY)).toBe(false);
    expect(isNonNegative(undefined)).toBe(false);
  });
});
