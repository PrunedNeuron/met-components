import { describe, expect, it } from "vitest";
import { nameForTag } from "./contractIndex";

describe("nameForTag", () => {
  it("resolves canonical tags and aliases case-insensitively, and nothing else", () => {
    expect(nameForTag("met-figure")).toBe("figure");
    expect(nameForTag("WIKI-FIGURE")).toBe("figure");
    expect(nameForTag("div")).toBeUndefined();
  });
});
