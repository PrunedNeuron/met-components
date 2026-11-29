import { describe, expect, it } from "vitest";
import { toLength, toMaxWidth } from "./cssLength";

describe("toLength (table widths - unchanged behavior)", () => {
  it("treats a bare number as px and keeps known units", () => {
    expect(toLength("120")).toBe("120px");
    expect(toLength("40%")).toBe("40%");
    expect(toLength("12rem")).toBe("12rem");
  });
  it("rejects anything else", () => {
    expect(toLength(undefined)).toBeNull();
    expect(toLength("12cqi")).toBeNull();
    expect(toLength("calc(1px)")).toBeNull();
  });
});

describe("toMaxWidth", () => {
  it("accepts positive numbers as px", () => {
    expect(toMaxWidth(720)).toBe("720px");
    expect(toMaxWidth("720")).toBe("720px");
    expect(toMaxWidth(" 720.5 ")).toBe("720.5px");
  });
  it("accepts lengths with units, including viewport/container units", () => {
    for (const v of ["80%", "60rem", "90vw", "50vmin", "70cqi", "100dvw"]) {
      expect(toMaxWidth(v)).toBe(v);
    }
    // Units match case-insensitively; the value is kept as authored.
    expect(toMaxWidth("80PX")).toBe("80PX");
  });
  it("accepts length functions", () => {
    expect(toMaxWidth("min(100%, 72rem)")).toBe("min(100%, 72rem)");
    expect(toMaxWidth("clamp(20rem, 80%, 90rem)")).toBe(
      "clamp(20rem, 80%, 90rem)",
    );
  });
  it("keeps the case of custom-property names inside an expression", () => {
    expect(toMaxWidth("calc(100% - var(--SidebarWidth))")).toBe(
      "calc(100% - var(--SidebarWidth))",
    );
  });
  it("rejects zero, negative, NaN and hostile values", () => {
    for (const v of [0, -5, Number.NaN, "0", "0%", "-10px", "", "auto"]) {
      expect(toMaxWidth(v as never)).toBeNull();
    }
    for (const v of ["url(x)", "10px;color:red", "min(1px){}", "80parsecs"]) {
      expect(toMaxWidth(v)).toBeNull();
    }
  });
});
