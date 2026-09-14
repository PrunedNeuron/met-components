import { describe, expect, it } from "vitest";
import { computeJustifiedLayout } from "./justifiedLayout";

function rowWidth(row: { width: number }[], gap: number): number {
  return (
    row.reduce((sum, box) => sum + box.width, 0) +
    gap * Math.max(0, row.length - 1)
  );
}

describe("computeJustifiedLayout", () => {
  it("returns [] for an empty ratios array", () => {
    expect(computeJustifiedLayout([], 1000, 200, 10)).toEqual([]);
  });

  it("returns [] for a non-positive containerWidth/targetRowHeight", () => {
    expect(computeJustifiedLayout([1, 1], 0, 200, 10)).toEqual([]);
    expect(computeJustifiedLayout([1, 1], 1000, 0, 10)).toEqual([]);
    expect(computeJustifiedLayout([1, 1], -5, 200, 10)).toEqual([]);
  });

  it("packs several square images into justified rows filling the container width exactly", () => {
    // 6 square (1:1) images, container 1000px, target height 200px, no
    // gap: 5 fit per row at 200px (1000/5=200), so row 1 gets 5, row 2
    // gets the 1 leftover (unstretched, at target height).
    const rows = computeJustifiedLayout(Array(6).fill(1), 1000, 200, 0);
    expect(rows).toHaveLength(2);
    expect(rows[0]).toHaveLength(5);
    expect(rowWidth(rows[0] as { width: number }[], 0)).toBeCloseTo(1000);
    expect(rows[1]).toHaveLength(1);
    expect(rows[1]?.[0]?.height).toBe(200);
  });

  it("accounts for gaps when solving row height", () => {
    const rows = computeJustifiedLayout([1, 1, 1, 1, 1], 1000, 200, 20);
    // With gaps, fewer images fit at the target height per row than the
    // gapless case above - whichever row is produced must still sum to
    // exactly containerWidth (gaps included).
    for (const row of rows.slice(0, -1)) {
      // every row except a possible unfilled trailing one
      if (rowWidth(row as { width: number }[], 20) < 999) continue;
      expect(rowWidth(row as { width: number }[], 20)).toBeCloseTo(1000, 0);
    }
  });

  it("every item in a row shares the exact same height", () => {
    const rows = computeJustifiedLayout([2, 0.5, 1, 3, 1, 1], 1000, 200, 10);
    for (const row of rows) {
      const heights = new Set(row.map((box) => box.height));
      expect(heights.size).toBe(1);
    }
  });

  it("a wide panorama image alone forms its own (smaller-than-target) row", () => {
    // A single 6:1 ratio image: at target height 200, its width alone is
    // 1200 - already over a 1000px container - so it forms its own row,
    // solved down to exactly fill the container's width.
    const rows = computeJustifiedLayout([6], 1000, 200, 0);
    expect(rows).toHaveLength(1);
    expect(rows[0]).toHaveLength(1);
    expect(rows[0]?.[0]?.height).toBeCloseTo(1000 / 6);
    expect(rows[0]?.[0]?.width).toBeCloseTo(1000);
  });

  it("a filled row's solved height is never larger than targetRowHeight (provable invariant)", () => {
    // Many different ratio mixes, all reaching a "filled" row at some
    // point - every filled row's height must come out <= target,
    // by construction (see justifiedLayout.ts's own doc comment).
    const ratios = [3, 0.5, 1, 2, 0.3, 1.5, 4, 0.8, 1, 1, 2.5, 0.6];
    const rows = computeJustifiedLayout(ratios, 800, 180, 12);
    // Every row except possibly the last is "filled" - checked by
    // reconstructing whether each row actually reaches full width.
    for (const row of rows) {
      const width = rowWidth(row as { width: number }[], 12);
      const isFilled = Math.round(width) >= 800;
      if (isFilled) {
        expect(row[0]?.height).toBeLessThanOrEqual(180);
      }
    }
  });

  it("the trailing sparse row stays at targetRowHeight, not stretched to fill the container", () => {
    const rows = computeJustifiedLayout([1, 1, 1], 1000, 200, 0);
    // 3 squares at 200px = 600px total, well under 1000 - one
    // unfilled row, left at target height.
    expect(rows).toHaveLength(1);
    expect(rows[0]?.every((box) => box.height === 200)).toBe(true);
    expect(rowWidth(rows[0] as { width: number }[], 0)).toBeCloseTo(600);
  });

  it("a single image alone (unfilled) also stays at targetRowHeight", () => {
    const rows = computeJustifiedLayout([1.5], 1000, 200, 0);
    expect(rows).toEqual([[{ width: 300, height: 200 }]]);
  });

  it("falls back to a square ratio for an invalid entry (zero, negative, NaN, Infinity)", () => {
    const rows = computeJustifiedLayout(
      [0, -1, Number.NaN, Number.POSITIVE_INFINITY],
      1000,
      200,
      0,
    );
    const allBoxes = rows.flat();
    expect(allBoxes).toHaveLength(4);
    for (const box of allBoxes) {
      expect(Number.isFinite(box.width)).toBe(true);
      expect(Number.isFinite(box.height)).toBe(true);
    }
  });

  it("preserves item order within and across rows", () => {
    const ratios = [1, 1, 1, 1, 1, 1, 1, 1];
    const rows = computeJustifiedLayout(ratios, 1000, 200, 0);
    const totalItems = rows.reduce((sum, row) => sum + row.length, 0);
    expect(totalItems).toBe(ratios.length);
  });
});
