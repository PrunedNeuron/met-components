import { afterEach, describe, expect, it, vi } from "vitest";
import type { PropContractEntry } from "../contracts/componentContract";
import { figureGridContract } from "../contracts/figure-grid.contract";
import {
  buildContractAttributeTable,
  parseContractAttribute,
  readContractAttribute,
} from "./contractAttributes";

const layout: PropContractEntry = {
  attribute: "layout",
  kind: "enum",
  values: ["grid", "row"],
  aliases: { column: "grid" },
  configurableDefault: false,
  inheritable: false,
  security: "none",
  description: "",
};

afterEach(() => vi.restoreAllMocks());

describe("parseContractAttribute", () => {
  it("resolves a declared value alias to its canonical value", () => {
    expect(parseContractAttribute("x-a", "layout", layout, "column")).toBe(
      "grid",
    );
    expect(parseContractAttribute("x-a", "layout", layout, " column ")).toBe(
      "grid",
    );
  });

  it("passes known values through without a warning", () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    expect(parseContractAttribute("x-b", "layout", layout, "row")).toBe("row");
    expect(warn).not.toHaveBeenCalled();
  });

  it("passes an unknown value through and warns exactly once", () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    expect(parseContractAttribute("x-c", "layout", layout, "zigzag")).toBe(
      "zigzag",
    );
    parseContractAttribute("x-c", "layout", layout, "zigzag");
    expect(warn).toHaveBeenCalledTimes(1);
    expect(warn.mock.calls[0]?.[0]).toContain('layout="zigzag"');
  });

  it("never warns for an absent or empty value", () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    expect(parseContractAttribute("x-d", "layout", layout, null)).toBe(
      undefined,
    );
    parseContractAttribute("x-d", "layout", layout, "");
    expect(warn).not.toHaveBeenCalled();
  });
});

describe("attribute aliases", () => {
  it("observes the alias and maps it to the canonical attribute", () => {
    const table = buildContractAttributeTable(figureGridContract);
    expect(table.observedAttributes).toContain("row-height");
    expect(table.aliasToAttr.get("row-height")).toBe("target-row-height");
    expect(table.attrToProp.has("row-height")).toBe(false);
  });

  it("reads the canonical attribute first, the alias as a fallback", () => {
    const entry = figureGridContract.props.targetRowHeight as PropContractEntry;
    const el = document.createElement("div");
    el.setAttribute("row-height", "300");
    expect(readContractAttribute(el, "target-row-height", entry)).toBe("300");
    el.setAttribute("target-row-height", "450");
    expect(readContractAttribute(el, "target-row-height", entry)).toBe("450");
  });
});
