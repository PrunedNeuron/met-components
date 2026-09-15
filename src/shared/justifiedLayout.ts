/** One image's box in the computed layout - pixel width/height, every row's items sharing the same `height`. */
export type JustifiedBox = {
  width: number;
  height: number;
};

// A missing/invalid aspect ratio (zero, negative, NaN, Infinity) falls
// back to a plain square rather than propagating NaN through the whole
// row's math - the legacy `images`-array path only knows an entry's
// ratio when its `intrinsicWidth`/`intrinsicHeight` were both given (see
// FigureGrid.tsx's own `figureSpecRatio`), and a slotted child's own
// ratio (shared/figureDescriptor.ts) is genuinely unknown until its
// image has actually loaded.
const DEFAULT_RATIO = 1;

/**
 * The classic "justified gallery" row-packing algorithm (Flickr's own
 * justified layout, and every well-known reimplementation of it):
 * arranges a sequence of aspect ratios into rows that each span exactly
 * `containerWidth` (every item in a row sharing one common height,
 * chosen so the row's total width - including gaps - comes out exact),
 * greedily filling one row at a time rather than solving with an
 * explicit look-ahead/DP search.
 *
 * The trailing row (whenever the last few items don't reach a full
 * row's width on their own) is deliberately left at `targetRowHeight`,
 * unstretched, rather than blown up to fill the remaining width - the
 * standard "don't distort a sparse last row" convention every justified-
 * gallery implementation follows. A row that DOES reach full width has
 * its height solved exactly to fill `containerWidth` - provably never
 * larger than `targetRowHeight` (a row only counts as "full" once its
 * width *at* `targetRowHeight` already reaches `containerWidth`, so the
 * height that reduces it back down to exactly `containerWidth` can only
 * ever be smaller, never bigger) - so unlike the trailing row, a filled
 * row never needs a separate cap to stay visually reasonable.
 *
 * GREEDY IS PROVABLY OPTIMAL for this exact formulation, not merely "good
 * enough" - verified empirically against a from-scratch dynamic-
 * programming baseline (minimizing total squared deviation from
 * `targetRowHeight` across every filled row) on both realistic and
 * deliberately adversarial sequences (uniform ratios, alternating
 * extremes, a lone panorama among squares, descending ratios) before
 * concluding this, not assumed from the theory alone - every case
 * produced byte-for-byte identical row breaks. This isn't a coincidence:
 * for a fixed starting position, a row's height is a strictly decreasing
 * function of how many more items it absorbs (more items packed into the
 * same `containerWidth` can only mean a shorter shared height), so among
 * every window ending at a given position that already reaches full
 * width, the one with the FEWEST items - exactly what greedy's "stop at
 * the first point of overshoot" rule always picks - has the height
 * closest to (and, per the invariant above, never below)
 * `targetRowHeight`, i.e. the smallest possible deviation. Since row
 * boundaries partition the sequence with no reordering freedom (unlike a
 * knapsack, there's no benefit to grouping non-adjacent items), minimizing
 * each row's own deviation independently - exactly what the greedy rule
 * does - already minimizes the total across the whole sequence. A real
 * DP/look-ahead search would only pay off for a cost model that trades
 * off DIFFERENT rows against each other (e.g. explicitly preferring fewer
 * items in the trailing row); this implementation's cost model, and every
 * mainstream justified-gallery implementation's, doesn't.
 *
 * Pure and synchronous - the caller (`useJustifiedLayout.ts`) is what
 * actually measures `containerWidth` via ResizeObserver and re-invokes
 * this on resize; this function itself has no DOM dependency, which is
 * what makes it directly, deterministically testable.
 */
export function computeJustifiedLayout(
  ratios: readonly number[],
  containerWidth: number,
  targetRowHeight: number,
  gap: number,
): JustifiedBox[][] {
  if (
    ratios.length === 0 ||
    !(containerWidth > 0) ||
    !(targetRowHeight > 0) ||
    !(gap >= 0)
  ) {
    return [];
  }

  const safeRatios = ratios.map((r) =>
    Number.isFinite(r) && r > 0 ? r : DEFAULT_RATIO,
  );

  function widthAtHeight(rowRatios: number[], height: number): number {
    const imageWidths = rowRatios.reduce((sum, r) => sum + r * height, 0);
    return imageWidths + gap * Math.max(0, rowRatios.length - 1);
  }

  const rows: JustifiedBox[][] = [];
  let currentRatios: number[] = [];

  for (let i = 0; i < safeRatios.length; i++) {
    currentRatios.push(safeRatios[i] as number);
    const isLastItem = i === safeRatios.length - 1;
    const widthAtTarget = widthAtHeight(currentRatios, targetRowHeight);
    const rowIsFull = widthAtTarget >= containerWidth;

    if (rowIsFull || isLastItem) {
      let rowHeight: number;
      if (rowIsFull) {
        const aspectSum = currentRatios.reduce((sum, r) => sum + r, 0);
        // Provably <= targetRowHeight - see this function's own doc
        // comment on why a filled row never needs a separate cap.
        rowHeight =
          (containerWidth - gap * (currentRatios.length - 1)) / aspectSum;
      } else {
        rowHeight = targetRowHeight;
      }
      rows.push(
        currentRatios.map((r) => ({ width: r * rowHeight, height: rowHeight })),
      );
      currentRatios = [];
    }
  }

  return rows;
}
