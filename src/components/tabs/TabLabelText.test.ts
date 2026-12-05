import { describe, expect, it } from "vitest";
import { tabAccessibleName } from "./TabLabelText";

describe("tabAccessibleName", () => {
  it("names a tab with a short label by its full label and badge", () => {
    expect(tabAccessibleName("C1: Infrastructure", "C1")).toBe(
      "C1: Infrastructure",
    );
    expect(tabAccessibleName("P1: QPE", "P1", " 3 ")).toBe("P1: QPE 3");
  });

  it("leaves every other tab named by its content", () => {
    expect(tabAccessibleName("Note: draft", "")).toBeUndefined();
    expect(tabAccessibleName("Results", "", "3")).toBeUndefined();
  });
});
