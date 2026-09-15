import { describe, expect, it } from "vitest";
import { figureContract } from "./figure.contract";
import { figureGridContract } from "./figure-grid.contract";
import { mathContract } from "./math.contract";
import { componentContracts } from "./registry";

describe("componentContracts registry", () => {
  it("lists every known component contract exactly once", () => {
    expect(componentContracts).toHaveLength(3);
    const names = componentContracts.map((c) => c.name);
    expect(new Set(names).size).toBe(names.length);
  });

  it("includes figure, figure-grid, and math - the current known components", () => {
    const names = componentContracts.map((c) => c.name);
    expect(names).toContain(figureContract.name);
    expect(names).toContain(figureGridContract.name);
    expect(names).toContain(mathContract.name);
  });

  it("every entry has a `name`, `tag`, and `props` - what every generator consuming this list actually reads", () => {
    for (const contract of componentContracts) {
      expect(typeof contract.name).toBe("string");
      expect(contract.tag).toMatch(/^met-/);
      expect(typeof contract.props).toBe("object");
    }
  });
});
