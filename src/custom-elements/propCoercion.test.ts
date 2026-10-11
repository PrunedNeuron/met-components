import { describe, expect, it, vi } from "vitest";
import {
  coerceAssignedValue,
  parseAttributeValue,
  stringifyPropValue,
} from "./propCoercion";

describe("parseAttributeValue", () => {
  describe("boolean", () => {
    it("absent (null) -> undefined, not false, so ?? fallback chains keep working", () => {
      expect(parseAttributeValue("boolean", null)).toBeUndefined();
    });

    it("bare/empty value -> true (the native HTML boolean-attribute idiom)", () => {
      expect(parseAttributeValue("boolean", "")).toBe(true);
    });

    it.each(["true", "yes", "1", "9", "TRUE", "Yes"])(
      "explicit truthy word %j -> true",
      (raw) => {
        expect(parseAttributeValue("boolean", raw)).toBe(true);
      },
    );

    it.each(["false", "no", "0", "FALSE", "anything-else"])(
      "explicit falsy word %j -> false (never collapsed into absent)",
      (raw) => {
        expect(parseAttributeValue("boolean", raw)).toBe(false);
      },
    );
  });

  describe("string / enum", () => {
    it("absent -> undefined", () => {
      expect(parseAttributeValue("string", null)).toBeUndefined();
      expect(parseAttributeValue("enum", null)).toBeUndefined();
    });

    it('explicitly empty string -> "" (the alt="" case), not undefined', () => {
      expect(parseAttributeValue("string", "")).toBe("");
    });

    it("passes a non-empty value through unchanged", () => {
      expect(parseAttributeValue("string", "storm.png")).toBe("storm.png");
      expect(parseAttributeValue("enum", "responsive")).toBe("responsive");
    });
  });

  describe("number", () => {
    it("absent -> undefined", () => {
      expect(parseAttributeValue("number", null)).toBeUndefined();
    });

    it("empty string -> undefined (no sensible numeric value), not NaN", () => {
      expect(parseAttributeValue("number", "")).toBeUndefined();
    });

    it("parses a valid number", () => {
      expect(parseAttributeValue("number", "600")).toBe(600);
      expect(parseAttributeValue("number", "0.08")).toBe(0.08);
    });

    it("a non-numeric value -> undefined rather than NaN", () => {
      expect(parseAttributeValue("number", "not-a-number")).toBeUndefined();
    });
  });

  describe("numberOrAuto (FigureGrid's columns)", () => {
    it("parses a valid number, exactly like plain number", () => {
      expect(parseAttributeValue("numberOrAuto", "6")).toBe(6);
    });

    it('the literal "auto" passes through unparsed, not NaN', () => {
      expect(parseAttributeValue("numberOrAuto", "auto")).toBe("auto");
    });

    it('"auto" is matched case-insensitively', () => {
      expect(parseAttributeValue("numberOrAuto", "AUTO")).toBe("auto");
    });

    it("a non-numeric, non-auto value -> undefined rather than NaN", () => {
      expect(
        parseAttributeValue("numberOrAuto", "not-a-number"),
      ).toBeUndefined();
    });

    it("absent -> undefined", () => {
      expect(parseAttributeValue("numberOrAuto", null)).toBeUndefined();
    });

    it("empty string -> undefined", () => {
      expect(parseAttributeValue("numberOrAuto", "")).toBeUndefined();
    });
  });

  describe("json", () => {
    it("absent -> undefined", () => {
      expect(parseAttributeValue("json", null)).toBeUndefined();
    });

    it("empty string -> undefined", () => {
      expect(parseAttributeValue("json", "")).toBeUndefined();
    });

    it("parses valid JSON", () => {
      expect(parseAttributeValue("json", '[{"src":"a.png"}]')).toEqual([
        { src: "a.png" },
      ]);
    });

    it("malformed JSON -> undefined, reported via console.error, does not throw", () => {
      const spy = vi.spyOn(console, "error").mockImplementation(() => {});
      expect(parseAttributeValue("json", "{not valid")).toBeUndefined();
      expect(spy).toHaveBeenCalledOnce();
      spy.mockRestore();
    });
  });
});

describe("stringifyPropValue", () => {
  describe("boolean", () => {
    it('true -> "" (bare-attribute reflection)', () => {
      expect(stringifyPropValue("boolean", true)).toBe("");
    });

    it('false -> the literal "false" (NOT null/attribute-removal - see this module\'s own comment)', () => {
      expect(stringifyPropValue("boolean", false)).toBe("false");
    });

    it("undefined/null -> null (attribute removal)", () => {
      expect(stringifyPropValue("boolean", undefined)).toBeNull();
      expect(stringifyPropValue("boolean", null)).toBeNull();
    });

    it("round-trips false through parseAttributeValue as real false, not undefined", () => {
      const stringified = stringifyPropValue("boolean", false);
      expect(parseAttributeValue("boolean", stringified)).toBe(false);
    });

    it("round-trips true through parseAttributeValue as true", () => {
      const stringified = stringifyPropValue("boolean", true);
      expect(parseAttributeValue("boolean", stringified)).toBe(true);
    });
  });

  describe("other kinds", () => {
    it("undefined/null always -> null regardless of kind", () => {
      for (const kind of ["string", "number", "json", "enum"] as const) {
        expect(stringifyPropValue(kind, undefined)).toBeNull();
        expect(stringifyPropValue(kind, null)).toBeNull();
      }
    });

    it("json stringifies structured values", () => {
      expect(stringifyPropValue("json", [{ src: "a.png" }])).toBe(
        '[{"src":"a.png"}]',
      );
    });

    it("number/string/enum stringify via String()", () => {
      expect(stringifyPropValue("number", 600)).toBe("600");
      expect(stringifyPropValue("string", "storm.png")).toBe("storm.png");
      expect(stringifyPropValue("enum", "responsive")).toBe("responsive");
    });

    it("explicitly empty string round-trips through stringify/parse unchanged", () => {
      expect(stringifyPropValue("string", "")).toBe("");
      expect(
        parseAttributeValue("string", stringifyPropValue("string", "")),
      ).toBe("");
    });
  });
});

describe("coerceAssignedValue", () => {
  it("parses a string assigned to a non-string-kind property like the attribute would be", () => {
    expect(coerceAssignedValue("boolean", "false")).toBe(false);
    expect(coerceAssignedValue("boolean", "")).toBe(true);
    expect(coerceAssignedValue("boolean", "true")).toBe(true);
    expect(coerceAssignedValue("number", "420")).toBe(420);
    expect(coerceAssignedValue("numberOrAuto", "auto")).toBe("auto");
    expect(coerceAssignedValue("json", '[{"src":"a.png"}]')).toEqual([
      { src: "a.png" },
    ]);
  });

  it("passes typed values and string-kind strings through unchanged", () => {
    const value = [{ src: "a.png" }];
    expect(coerceAssignedValue("json", value)).toBe(value);
    expect(coerceAssignedValue("boolean", false)).toBe(false);
    expect(coerceAssignedValue("number", 3)).toBe(3);
    expect(coerceAssignedValue("string", "false")).toBe("false");
    expect(coerceAssignedValue("enum", "card")).toBe("card");
    expect(coerceAssignedValue("boolean", undefined)).toBeUndefined();
  });
});
