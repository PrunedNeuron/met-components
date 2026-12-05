import { describe, expect, it } from "vitest";
import { countTracks, requestedSpan } from "./cardSpans";

const card = (span?: string) => {
  const el = document.createElement("met-card");
  if (span !== undefined) el.setAttribute("span", span);
  return el;
};

describe("requestedSpan", () => {
  it.each([
    [undefined, 0, "auto", 1],
    [undefined, 0, "editorial", 2],
    [undefined, 1, "editorial", 1],
    ["3", 0, "auto", 3],
    ["3", 0, "editorial", 3],
    ["1", 0, "editorial", 1],
    ["9", 0, "auto", 4],
    ["0", 0, "auto", 1],
    ["x", 0, "auto", 1],
    ["3", 0, "list", 1],
    [undefined, 0, "list", 1],
  ])("span=%s index=%s layout=%s -> %s", (span, index, layout, expected) => {
    expect(requestedSpan(card(span), index, layout)).toBe(expected);
  });
});

describe("countTracks", () => {
  it.each([
    ["300px 300px 300px", 3],
    ["0px 412px", 2],
    ["[a] 100px [b] 100px [c]", 2],
    ["none", 1],
    ["", 1],
  ])("%j -> %s", (value, expected) => {
    expect(countTracks(value)).toBe(expected);
  });
});
