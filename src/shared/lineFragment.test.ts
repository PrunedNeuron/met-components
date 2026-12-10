import { describe, expect, it } from "vitest";
import { fragmentIndexAt, fragmentReference } from "./lineFragment";

const rect = (left: number, top: number, width: number, height = 20) =>
  ({
    left,
    top,
    width,
    height,
    right: left + width,
    bottom: top + height,
    x: left,
    y: top,
  }) as DOMRect;

// A citation that starts at the right end of line 1 and wraps to line 2.
const wrapped = [rect(900, 100, 120), rect(40, 124, 60)];

describe("line fragments", () => {
  it("picks the fragment under the pointer", () => {
    expect(fragmentIndexAt(wrapped, { x: 950, y: 110 })).toBe(0);
    expect(fragmentIndexAt(wrapped, { x: 60, y: 130 })).toBe(1);
  });

  it("picks the nearest fragment for a point between lines", () => {
    expect(fragmentIndexAt(wrapped, { x: 45, y: 122 })).toBe(1);
  });

  it("anchors the virtual reference to that fragment only", () => {
    const element = {
      getClientRects: () => wrapped,
      getBoundingClientRect: () => rect(40, 100, 980, 44),
    } as unknown as Element;
    expect(fragmentReference(element, 1).getBoundingClientRect().left).toBe(40);
    expect(fragmentReference(element, 0).getBoundingClientRect().left).toBe(
      900,
    );
    // The link stopped wrapping (resize): clamp to what exists.
    const single = {
      ...element,
      getClientRects: () => [rect(40, 100, 180)],
    } as unknown as Element;
    expect(fragmentReference(single, 1).getBoundingClientRect().width).toBe(
      180,
    );
  });
});
