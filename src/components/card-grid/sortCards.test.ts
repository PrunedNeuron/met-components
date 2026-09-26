import { describe, expect, it } from "vitest";
import {
  compareSortKeys,
  extractSortKey,
  isValidIsoDateKey,
  isValidNumberKey,
  type SortableCard,
  sortCards,
} from "./sortCards";

describe("isValidIsoDateKey", () => {
  it("accepts a real calendar date", () => {
    expect(isValidIsoDateKey("2025-07-28")).toBe(true);
  });

  it("rejects a shape-valid but out-of-range month", () => {
    expect(isValidIsoDateKey("2025-99-74")).toBe(false);
  });

  it("rejects Feb 30 on a non-leap year", () => {
    expect(isValidIsoDateKey("2025-02-30")).toBe(false);
  });

  it("rejects Feb 29 on a non-leap year", () => {
    expect(isValidIsoDateKey("2023-02-29")).toBe(false);
  });

  it("accepts Feb 29 on a real leap year (divisible by 4, not by 100)", () => {
    expect(isValidIsoDateKey("2024-02-29")).toBe(true);
  });

  it("rejects Feb 29 on a century year not divisible by 400", () => {
    expect(isValidIsoDateKey("1900-02-29")).toBe(false);
  });

  it("accepts Feb 29 on a century year divisible by 400", () => {
    expect(isValidIsoDateKey("2000-02-29")).toBe(true);
  });

  it("rejects month 00 and day 00", () => {
    expect(isValidIsoDateKey("2025-00-00")).toBe(false);
  });

  it("rejects a non-ISO shape entirely", () => {
    expect(isValidIsoDateKey("07/28/2025")).toBe(false);
    expect(isValidIsoDateKey("2025-7-28")).toBe(false);
    expect(isValidIsoDateKey("")).toBe(false);
  });
});

describe("isValidNumberKey", () => {
  it("accepts an ordinary integer/decimal", () => {
    expect(isValidNumberKey("42")).toBe(true);
    expect(isValidNumberKey("3.14")).toBe(true);
    expect(isValidNumberKey("-7")).toBe(true);
  });

  it("rejects an empty string, not treating it as 0", () => {
    expect(isValidNumberKey("")).toBe(false);
  });

  it("rejects a whitespace-only string", () => {
    expect(isValidNumberKey("   ")).toBe(false);
  });

  it("trims surrounding whitespace before validating", () => {
    expect(isValidNumberKey("  42  ")).toBe(true);
  });

  it("rejects non-finite values", () => {
    expect(isValidNumberKey("Infinity")).toBe(false);
    expect(isValidNumberKey("NaN")).toBe(false);
  });

  it("rejects non-numeric text", () => {
    expect(isValidNumberKey("abc")).toBe(false);
  });
});

describe("extractSortKey", () => {
  it("returns undefined for a missing data-* attribute", () => {
    const get = () => null;
    expect(extractSortKey(get, "priority", "text")).toBeUndefined();
  });

  it("returns the raw value for sort-type text regardless of shape", () => {
    const get = (name: string) => (name === "data-label" ? "  Z  " : null);
    expect(extractSortKey(get, "label", "text")).toBe("  Z  ");
  });

  it("returns undefined for an invalid date value", () => {
    const get = () => "2025-13-40";
    expect(extractSortKey(get, "start-date", "date")).toBeUndefined();
  });

  it("returns the value for a valid date", () => {
    const get = () => "2025-07-28";
    expect(extractSortKey(get, "start-date", "date")).toBe("2025-07-28");
  });

  it("returns undefined for an invalid number value", () => {
    const get = () => "";
    expect(extractSortKey(get, "priority", "number")).toBeUndefined();
  });
});

describe("compareSortKeys", () => {
  it("sorts missing/invalid values after every valid value in ascending order", () => {
    expect(compareSortKeys(undefined, "a", "text", "asc")).toBeGreaterThan(0);
    expect(compareSortKeys("a", undefined, "text", "asc")).toBeLessThan(0);
  });

  it("sorts missing/invalid values after every valid value in descending order too - invalid-vs-valid is never inverted by direction", () => {
    expect(compareSortKeys(undefined, "a", "text", "desc")).toBeGreaterThan(0);
    expect(compareSortKeys("a", undefined, "text", "desc")).toBeLessThan(0);
  });

  it("treats two missing/invalid values as equal", () => {
    expect(compareSortKeys(undefined, undefined, "text", "asc")).toBe(0);
  });

  it("compares numbers numerically, not lexicographically", () => {
    expect(compareSortKeys("9", "10", "number", "asc")).toBeLessThan(0);
  });

  it("compares dates as ISO strings, ascending and descending", () => {
    expect(
      compareSortKeys("2025-07-28", "2025-09-21", "date", "asc"),
    ).toBeLessThan(0);
    expect(
      compareSortKeys("2025-07-28", "2025-09-21", "date", "desc"),
    ).toBeGreaterThan(0);
  });
});

describe("sortCards", () => {
  type Item = { id: string; attrs: Record<string, string> };

  function makeCards(
    entries: Array<[id: string, attrs: Record<string, string>]>,
  ): SortableCard<Item>[] {
    return entries.map(([id, attrs], originalIndex) => ({
      element: { id, attrs },
      originalIndex,
    }));
  }

  const getAttribute = (item: Item) => (name: string) =>
    item.attrs[name] ?? null;

  it("sorts ascending by a numeric data-* key", () => {
    const cards = makeCards([
      ["c", { "data-priority": "3" }],
      ["a", { "data-priority": "1" }],
      ["b", { "data-priority": "2" }],
    ]);
    const sorted = sortCards(cards, getAttribute, "priority", "number", "asc");
    expect(sorted.map((c) => c.element.id)).toEqual(["a", "b", "c"]);
  });

  it("sorts descending by a date key", () => {
    const cards = makeCards([
      ["early", { "data-start-date": "2019-06-16" }],
      ["late", { "data-start-date": "2026-07-13" }],
      ["mid", { "data-start-date": "2023-10-24" }],
    ]);
    const sorted = sortCards(cards, getAttribute, "start-date", "date", "desc");
    expect(sorted.map((c) => c.element.id)).toEqual(["late", "mid", "early"]);
  });

  it("keeps a stable, authored-order tie-break for equal keys", () => {
    const cards = makeCards([
      ["first", { "data-priority": "1" }],
      ["second", { "data-priority": "1" }],
      ["third", { "data-priority": "1" }],
    ]);
    const sorted = sortCards(cards, getAttribute, "priority", "number", "asc");
    expect(sorted.map((c) => c.element.id)).toEqual([
      "first",
      "second",
      "third",
    ]);
  });

  it("always sorts missing/invalid keys after valid ones, both directions, preserving their own relative authored order", () => {
    const cards = makeCards([
      ["no-key-1", {}],
      ["b", { "data-priority": "2" }],
      ["no-key-2", {}],
      ["a", { "data-priority": "1" }],
    ]);
    const asc = sortCards(cards, getAttribute, "priority", "number", "asc");
    expect(asc.map((c) => c.element.id)).toEqual([
      "a",
      "b",
      "no-key-1",
      "no-key-2",
    ]);
    const desc = sortCards(cards, getAttribute, "priority", "number", "desc");
    expect(desc.map((c) => c.element.id)).toEqual([
      "b",
      "a",
      "no-key-1",
      "no-key-2",
    ]);
  });
});
