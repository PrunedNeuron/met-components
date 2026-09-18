import { describe, expect, it } from "vitest";
import { componentContracts } from "../../contracts/registry";
import { contractToArgTypes } from "./contractToArgTypes";

describe("contractToArgTypes", () => {
  it("produces exactly one entry per contract prop, for every registered component", () => {
    for (const contract of componentContracts) {
      const argTypes = contractToArgTypes(contract);
      expect(Object.keys(argTypes).sort()).toEqual(
        Object.keys(contract.props).sort(),
      );
    }
  });

  it("gives an enum prop a select control with its exact contract values as options", () => {
    const figure = componentContracts.find((c) => c.name === "figure");
    if (!figure) throw new Error("figure contract missing from registry");
    const argTypes = contractToArgTypes(figure);
    const variant = argTypes.variant;
    if (!variant) throw new Error("figure contract has no 'variant' prop");
    expect(variant.control).toEqual({ type: "select" });
    expect(variant.options).toEqual(figure.props.variant?.values);
  });

  it("formats a literal default as its exact JSON value, and omits defaultValue when there is none", () => {
    const carousel = componentContracts.find((c) => c.name === "carousel");
    if (!carousel) throw new Error("carousel contract missing from registry");
    const argTypes = contractToArgTypes(carousel);
    expect(argTypes.autoplay?.table.defaultValue).toEqual({
      summary: "true",
    });
    expect(argTypes.label?.table.defaultValue).toBeUndefined();
  });

  it("omits table.type for a json-kind prop, so Storybook falls back to react-docgen's own more precise inferred type instead of a blunt 'unknown'", () => {
    const figureGrid = componentContracts.find((c) => c.name === "figure-grid");
    if (!figureGrid)
      throw new Error("figure-grid contract missing from registry");
    const argTypes = contractToArgTypes(figureGrid);
    expect(figureGrid.props.images?.kind).toBe("json");
    expect(argTypes.images?.table.type).toBeUndefined();
  });

  it("flags a deprecated prop's category and appends its replacement to the description", () => {
    for (const contract of componentContracts) {
      for (const [name, entry] of Object.entries(contract.props)) {
        if (!entry.deprecated) continue;
        const argType = contractToArgTypes(contract)[name];
        expect(argType?.table.category).toBe("Deprecated");
        expect(argType?.description).toContain(entry.deprecated);
      }
    }
  });
});
