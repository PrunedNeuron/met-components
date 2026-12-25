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
    const slider = componentContracts.find((c) => c.name === "slider");
    if (!slider) throw new Error("slider contract missing from registry");
    const argTypes = contractToArgTypes(slider);
    expect(argTypes.autoplay?.table.defaultValue).toEqual({
      summary: "false",
    });
    expect(argTypes.label?.table.defaultValue).toBeUndefined();
  });

  it("names a type for every prop, structured ones included", () => {
    for (const contract of componentContracts) {
      for (const [name, argType] of Object.entries(
        contractToArgTypes(contract),
      )) {
        const summary = argType.table.type.summary;
        expect(summary, `${contract.name}.${name}`).not.toBe("");
        expect(summary, `${contract.name}.${name}`).not.toBe("json");
      }
    }
  });

  it("offers a color picker only for a free-text color", () => {
    // Storybook warns on every render when a picker is bound to an enum.
    for (const contract of componentContracts) {
      for (const [name, argType] of Object.entries(
        contractToArgTypes(contract),
      )) {
        if (argType.control.type !== "color") continue;
        const entry = Object.entries(contract.props).find(
          ([prop]) => prop === name,
        )?.[1];
        expect(entry?.kind, `${contract.name}.${name}`).toBe("string");
      }
    }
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
