import { useCallback, useLayoutEffect, useRef, useState } from "react";

export type RowBalanceBox = {
  width: number;
};

export type UseRowBalanceLayoutResult = {
  /** Attach to the items container (the `<ul>`) - measures its actual rendered width, exactly like `useJustifiedLayout`'s own `containerRef`. */
  containerRef: (node: HTMLElement | null) => void;
  /** Returns a stable per-index callback ref - attach to each item's own outer element (the `<li>`, for both a legacy `GridItem` and a slotted `<met-figure>` child's wrapper). See this file's own header comment for why measuring THIS element (rather than reaching into a slotted child's separate Shadow DOM for its caption) is what makes composition work uniformly. */
  itemRef: (index: number) => (node: HTMLElement | null) => void;
  /** One box per item, in order - `[]` before the container is first measured, or while `isStacked` is true (the caller falls back to CSS in both cases - see FigureGrid.tsx). */
  boxes: RowBalanceBox[];
  /** True once the container is measured and a single unwrapped row would squeeze every item below a readable width - see `MIN_AVG_ITEM_WIDTH`. A deliberate, deterministic fallback to a one-column stack (FigureGrid.css's own `--row-stacked` class), not an accidental `flex-wrap`. */
  isStacked: boolean;
};

const DEFAULT_RATIO = 1;
// A floor under any single item's own solved width - keeps a pathological
// caption (one taller, on its own, than the whole row's target height)
// from driving that item's width to zero or negative rather than merely
// "as narrow as this algorithm can make it while still fitting the row".
const MIN_ITEM_WIDTH = 60;
// Below this average per-item share of the container, an unwrapped single
// row reads as unreadably cramped - the row deliberately stacks into one
// column instead (see `isStacked`) rather than letting every item keep
// shrinking, or accidentally wrapping via a `flex-wrap` the base items
// container would otherwise inherit.
const MIN_AVG_ITEM_WIDTH = 160;
// Hard cap on how many measure-then-resolve passes a single "problem"
// (this exact containerWidth + ratio set) gets before this hook just
// settles on its latest solution rather than continuing to chase a moving
// target - real caption text only re-wraps at a handful of discrete width
// breakpoints, so a genuine fixed point is normally reached in 2-4 passes;
// this is a safety net against a pathological oscillation, not the
// expected path.
const MAX_ITERATIONS = 8;
// Below this, two widths are treated as "the same" - both for deciding
// whether a new solved width is worth re-rendering for, and for deciding
// whether a freshly measured height actually changed. Keeps the algorithm
// from chasing sub-pixel float noise forever.
const SETTLE_TOLERANCE_PX = 0.5;

/**
 * Distributes `availableWidth` across `rawWidths` proportionally, the same
 * way a plain `w * (availableWidth / sum(rawWidths))` scale would - except
 * no result ever ends up under `minWidth`, even after that scaling.
 *
 * A single global scale can't guarantee that on its own: one item's raw
 * (unclamped) width can already be at or below `minWidth` (a genuinely
 * extreme aspect ratio, or a caption tall enough to eat nearly this row's
 * whole target height), while the OTHER items' raw widths sum to more than
 * `availableWidth` allows - scaling every item down by the same factor to
 * make the total fit then pushes that already-small item below the floor
 * a second time, silently defeating it. This instead "water-fills": clamp
 * whichever items are below `minWidth` at exactly `minWidth`, remove them
 * from the pool, and redistribute only the REMAINING width across the
 * REMAINING (unclamped) items - repeating until nothing new clamps. Each
 * clamped item can only ever take width away from items not yet clamped,
 * never push an already-settled item back under the floor.
 *
 * If `minWidth * rawWidths.length` genuinely exceeds `availableWidth`
 * itself (every item can't simultaneously honor the floor - a real
 * possibility this hook's own `isStacked` heuristic is meant to catch
 * first, via `MIN_AVG_ITEM_WIDTH`, before this function ever needs to
 * make that call itself), this still returns every item at exactly
 * `minWidth` - visibly over-filling the row rather than silently
 * shrinking any one item below the floor callers actually asked for.
 */
function distributeWithFloor(
  rawWidths: readonly number[],
  availableWidth: number,
  minWidth: number,
): number[] {
  const n = rawWidths.length;
  const result = new Array<number>(n).fill(0);
  const clamped = new Array<boolean>(n).fill(false);
  let remainingWidth = availableWidth;

  // At most n passes: each pass either clamps at least one more item
  // (bounded by n items total) or finishes by scaling every still-open
  // item at once.
  for (let pass = 0; pass < n; pass++) {
    const openIndices: number[] = [];
    let openSum = 0;
    for (let i = 0; i < n; i++) {
      if (clamped[i]) continue;
      openIndices.push(i);
      openSum += rawWidths[i] ?? 0;
    }
    if (openIndices.length === 0) break;

    const scale = openSum > 0 ? Math.max(0, remainingWidth) / openSum : 0;
    let clampedAnyThisPass = false;
    for (const i of openIndices) {
      const scaled = (rawWidths[i] ?? 0) * scale;
      if (scaled < minWidth) {
        result[i] = minWidth;
        clamped[i] = true;
        remainingWidth -= minWidth;
        clampedAnyThisPass = true;
      }
    }
    if (!clampedAnyThisPass) {
      for (const i of openIndices) {
        result[i] = (rawWidths[i] ?? 0) * scale;
      }
      break;
    }
  }
  return result;
}

/**
 * The measuring/solving half of `layout="row"`'s balanced-row algorithm -
 * a true single-row layout where every item's TOTAL rendered height (image
 * plus whatever caption/attribution it has, not just the image) matches,
 * while each item's own image keeps its real aspect ratio and its caption
 * never renders wider than its own image (see FigureGrid.tsx's own
 * `GridItem`/slotted-item render for how `boxes` is applied).
 *
 * The core difficulty (see this component's spec): a caption's rendered
 * height depends on the width it wraps to, which is exactly the thing
 * this algorithm is solving for - there's no closed-form answer from
 * aspect ratios alone the way `justifiedLayout.ts` has for image-only
 * rows. This hook solves it with a real measured fixed-point iteration
 * instead of guessing:
 *
 * 1. Each item's own outer element (whatever `itemRef(i)` is attached to)
 *    is watched with a `ResizeObserver` - not its caption specifically.
 *    Watching the whole item's rendered height, at whatever width was
 *    last applied to it, is what lets this same algorithm work for both a
 *    legacy `GridItem` (caption in the same Shadow DOM as this hook) and a
 *    slotted `<met-figure>` child (its own, separate Shadow DOM this hook
 *    has no other way to see into) with zero special-casing - the `<li>`
 *    it renders inside always reports that child's true total rendered
 *    height, image and caption together, regardless of what's inside it.
 * 2. From a measured total height at a known applied width, this derives
 *    that item's own "non-image" height (whatever isn't the image itself,
 *    at that image's own aspect ratio) - effectively its caption's height
 *    at that width, without this hook ever needing to know what that
 *    content actually is.
 * 3. A common target total-figure height T is solved in closed form (see
 *    below) from every item's current "non-image height" estimate, sized
 *    so the row's resulting item widths sum to exactly the container's
 *    width.
 * 4. That new per-item width is applied (by the caller, via `boxes`),
 *    which may make a caption re-wrap to a different height - the
 *    ResizeObserver reports the new measurement, and this hook re-solves
 *    for a new T. Repeats until the solved widths stop changing
 *    (a real fixed point - most rows converge in a couple of passes,
 *    since caption height only actually changes at a handful of discrete
 *    text-wrap widths) or `MAX_ITERATIONS` is hit.
 *
 * The closed-form solve for T, given container width `W` (already net of
 * gaps), each item's aspect ratio `r_i`, and its current "non-image
 * height" estimate `c_i`:
 *
 *   width_i = r_i * (T - c_i)                              (image at height T-c_i, at its own aspect ratio)
 *   sum(width_i) = W
 *   => T * sum(r_i) - sum(r_i * c_i) = W
 *   => T = (W + sum(r_i * c_i)) / sum(r_i)
 *
 * This is a linearization (it assumes `c_i` stays constant across this one
 * pass, even though changing `width_i` can change it) - not an exact
 * closed-form solution to the real problem, which has no closed form at
 * all (caption height as a function of width is a real-DOM step function,
 * not a smooth one). Re-measuring and re-solving is what corrects for
 * that linearization error on the next pass, converging on the real
 * answer rather than a one-shot approximation of it.
 */
export function useRowBalanceLayout(
  ratios: readonly number[],
  gap: number,
): UseRowBalanceLayoutResult {
  const [containerEl, setContainerEl] = useState<HTMLElement | null>(null);
  const [containerWidth, setContainerWidth] = useState(0);
  const containerRef = useCallback((node: HTMLElement | null) => {
    setContainerEl(node);
  }, []);

  useLayoutEffect(() => {
    if (!containerEl) {
      setContainerWidth(0);
      return;
    }
    // Synchronous first measurement - see useJustifiedLayout.ts's
    // identical comment (no unsized first frame; offsetWidth ignores an
    // entrance animation's scale).
    const initialWidth = containerEl.offsetWidth;
    if (initialWidth > 0) setContainerWidth(initialWidth);
    const observer = new ResizeObserver((entries) => {
      const entry = entries[0];
      if (!entry) return;
      const width =
        entry.borderBoxSize?.[0]?.inlineSize ?? entry.contentRect.width;
      setContainerWidth(width);
    });
    observer.observe(containerEl);
    return () => observer.disconnect();
  }, [containerEl]);

  const count = ratios.length;
  const safeRatios = ratios.map((r) =>
    Number.isFinite(r) && r > 0 ? r : DEFAULT_RATIO,
  );
  const ratioSignature = safeRatios.join(",");

  // Each item's latest measured TOTAL rendered height (image + caption,
  // whatever it has) at whatever width was last applied to it - a plain
  // mutable map, not React state, since a raw measurement on its own
  // shouldn't force a re-render; `scheduleRecompute` (below) is the only
  // thing that actually does, once per coalesced batch of observer
  // callbacks rather than once per item.
  const measuredHeights = useRef<Map<number, number>>(new Map());
  const itemObservers = useRef<Map<number, ResizeObserver>>(new Map());
  const [recomputeTick, setRecomputeTick] = useState(0);
  const tickScheduled = useRef(false);

  const scheduleRecompute = useCallback(() => {
    if (tickScheduled.current) return;
    tickScheduled.current = true;
    // Coalesces every item's ResizeObserver firing for the same reflow
    // (the normal case: a freshly solved width applied to every item at
    // once) into a single recompute pass rather than N of them.
    queueMicrotask(() => {
      tickScheduled.current = false;
      setRecomputeTick((t) => t + 1);
    });
  }, []);

  // One stable callback-ref instance per index, cached rather than
  // created fresh on every call - `itemRef(i)` is typically called
  // directly inline in a render (`ref={itemRef(i)}`), and a fresh
  // function identity every render would make React detach and
  // re-attach (disconnect and re-observe) that item's ResizeObserver on
  // every single render, not just when the underlying DOM node actually
  // changes - constant, unnecessary observer churn, and a real risk of
  // losing a measurement between the detach and the next observation
  // firing.
  const itemRefCache = useRef<Map<number, (node: HTMLElement | null) => void>>(
    new Map(),
  );

  const itemRef = useCallback(
    (index: number) => {
      const cached = itemRefCache.current.get(index);
      if (cached) return cached;
      const ref = (node: HTMLElement | null) => {
        const existing = itemObservers.current.get(index);
        if (existing) {
          existing.disconnect();
          itemObservers.current.delete(index);
        }
        if (!node) {
          measuredHeights.current.delete(index);
          return;
        }
        const observer = new ResizeObserver((entries) => {
          const entry = entries[0];
          if (!entry) return;
          const height =
            entry.borderBoxSize?.[0]?.blockSize ?? entry.contentRect.height;
          const prev = measuredHeights.current.get(index);
          if (
            prev !== undefined &&
            Math.abs(prev - height) < SETTLE_TOLERANCE_PX
          ) {
            return;
          }
          measuredHeights.current.set(index, height);
          scheduleRecompute();
        });
        observer.observe(node);
        itemObservers.current.set(index, observer);
      };
      itemRefCache.current.set(index, ref);
      return ref;
    },
    [scheduleRecompute],
  );

  // Disconnects every still-live per-item observer on unmount - a normal
  // re-render never reaches this (itemRef's own cleanup, called with
  // `null` when React detaches a ref from a removed/replaced node, already
  // disconnects that one observer), only the whole hook instance going
  // away.
  useLayoutEffect(() => {
    return () => {
      for (const observer of itemObservers.current.values()) {
        observer.disconnect();
      }
      itemObservers.current.clear();
    };
  }, []);

  const [widths, setWidths] = useState<number[]>([]);
  // Identifies the current "problem" this hook is solving - a genuinely
  // new container width or ratio set resets the iteration budget below;
  // a recompute triggered by a fresh measurement of the SAME problem
  // keeps counting against it, so a pathological non-converging case
  // still settles deterministically rather than re-rendering forever.
  const problemKeyRef = useRef<string>("");
  const iterationRef = useRef(0);
  // Set right after this hook calls `setWidths` (below), cleared at the
  // very top of the NEXT effect run, regardless of what that run does -
  // a one-shot "the very next recompute tick, if one arrives, is the
  // expected echo of the write I just made" marker. This is what lets
  // `MAX_ITERATIONS` bound one convergence attempt instead of a
  // containerWidth/ratio combination's entire lifetime: once capped, a
  // recompute tick that arrives with this flag still set is just the
  // real DOM settling from this hook's own last applied width (expected,
  // already accounted for - skip it without attempting another write,
  // which is what actually stops a genuinely oscillating layout from
  // immediately looping again). A tick that arrives with this flag
  // already clear, while still capped, could only have been caused by
  // something else entirely - new/changed caption content, a slotted
  // child's own re-render, a font finishing loading, anything that
  // changes a measured height without this hook itself having written
  // anything new - which is exactly the "later, independent" case that
  // deserves its own fresh attempt, so that tick re-arms the budget
  // instead of being silently dropped forever.
  const awaitingOwnWriteEchoRef = useRef(false);

  // biome-ignore lint/correctness/useExhaustiveDependencies: `widths` (read via `prevWidths`/`changed` below, both derived from `safeRatios`) is deliberately read, not depended on - the same reason `useJustifiedLayout` doesn't depend on its own output either. This effect's job is reacting to a NEW measurement/container/ratio input, not to its own previous result; depending on `widths` would re-trigger this same effect from its own `setWidths` call, defeating the `changed` check's whole purpose of stopping once a fixed point is reached. `safeRatios`/`ratioSignature` are a fresh array/string every render derived from `ratios` (already a dependency via `ratioSignature`), not independent state.
  useLayoutEffect(() => {
    // Consumed unconditionally, right at the top, before any branch below
    // can return early - a stale `true` left over from a run that took a
    // different path must never leak into a later, unrelated run.
    const isOwnWriteEcho = awaitingOwnWriteEchoRef.current;
    awaitingOwnWriteEchoRef.current = false;

    const problemKey = `${containerWidth}|${ratioSignature}|${gap}`;
    if (problemKeyRef.current !== problemKey) {
      problemKeyRef.current = problemKey;
      iterationRef.current = 0;
    }

    // Prunes bookkeeping for any index beyond the current item count - a
    // shrunk item list (e.g. a slotted child removed) would otherwise
    // leak a stale cached ref/observer/measurement for an index nothing
    // renders anymore.
    for (const [index, observer] of itemObservers.current) {
      if (index >= count) {
        observer.disconnect();
        itemObservers.current.delete(index);
      }
    }
    for (const index of measuredHeights.current.keys()) {
      if (index >= count) measuredHeights.current.delete(index);
    }
    for (const index of itemRefCache.current.keys()) {
      if (index >= count) itemRefCache.current.delete(index);
    }

    if (!(containerWidth > 0) || count === 0) {
      if (widths.length !== 0) setWidths([]);
      return;
    }
    if (iterationRef.current >= MAX_ITERATIONS) {
      if (isOwnWriteEcho) return;
      // Re-arm: something other than this hook's own last write caused
      // this tick, at the same container width and ratios - see
      // `awaitingOwnWriteEchoRef`'s own comment above.
      iterationRef.current = 0;
    }

    const totalGap = gap * Math.max(0, count - 1);
    const availableWidth = Math.max(0, containerWidth - totalGap);
    const sumRatios = safeRatios.reduce((sum, r) => sum + r, 0);

    // The widths this pass's measurements were actually taken at - the
    // very first pass (nothing measured yet) has no such widths, so it
    // falls back to a plain aspect-ratio split ignoring captions
    // entirely, exactly `justifiedLayout.ts`'s single-row case. That's
    // already a reasonable starting point, and the real measurement it
    // produces feeds the next pass.
    const prevWidths =
      widths.length === count
        ? widths
        : safeRatios.map((r) => (r / sumRatios) * availableWidth);

    // Each item's own "non-image" (caption/attribution) height estimate,
    // derived from its last real measurement - see this file's own header
    // comment for the full derivation.
    const nonImageHeights = safeRatios.map((r, i) => {
      const measured = measuredHeights.current.get(i);
      if (measured === undefined) return 0;
      const prevWidth = prevWidths[i] ?? 0;
      const imageHeightAtPrevWidth = prevWidth / r;
      return Math.max(0, measured - imageHeightAtPrevWidth);
    });

    const weightedNonImageSum = safeRatios.reduce(
      (sum, r, i) => sum + r * (nonImageHeights[i] ?? 0),
      0,
    );
    const targetTotalHeight =
      (availableWidth + weightedNonImageSum) / sumRatios;

    // Unclamped, purely ratio/target-height-derived width - fed straight
    // into distributeWithFloor below, which is what actually applies
    // MIN_ITEM_WIDTH (and, unlike a plain per-item floor followed by a
    // single global renormalizing scale, keeps that floor from being
    // silently undone again by that same renormalization - see that
    // function's own header comment).
    const rawWidths = safeRatios.map((r, i) => {
      const imageHeight = targetTotalHeight - (nonImageHeights[i] ?? 0);
      return r * imageHeight;
    });
    const nextWidths = distributeWithFloor(
      rawWidths,
      availableWidth,
      MIN_ITEM_WIDTH,
    );

    const changed =
      nextWidths.length !== widths.length ||
      nextWidths.some(
        (w, i) => Math.abs(w - (widths[i] ?? 0)) > SETTLE_TOLERANCE_PX,
      );

    if (changed) {
      iterationRef.current += 1;
      // This write's own eventual reflow is what the NEXT effect run's
      // `isOwnWriteEcho` check (above) expects to see - see
      // `awaitingOwnWriteEchoRef`'s own comment for the full mechanism.
      awaitingOwnWriteEchoRef.current = true;
      setWidths(nextWidths);
    } else {
      // A genuine fixed point for THIS pass - not "no more attempts left
      // ever for this width/ratio combination". Resetting here (rather
      // than only on a new problemKey) is what stops MAX_ITERATIONS from
      // permanently disabling balancing for a container width/ratio set
      // that happens to persist across many later, unrelated content
      // changes (a caption edited after its own fonts/images finish
      // loading, a slotted child's own re-render, ...) - each such
      // change is its own new convergence attempt and deserves its own
      // full budget, even though `problemKey` (containerWidth|ratios|gap)
      // never itself changes for it.
      iterationRef.current = 0;
    }
  }, [containerWidth, ratioSignature, gap, count, recomputeTick]);

  const isStacked =
    containerWidth > 0 &&
    count > 0 &&
    containerWidth / count < MIN_AVG_ITEM_WIDTH;

  const boxes: RowBalanceBox[] =
    containerWidth > 0 && !isStacked && widths.length === count
      ? widths.map((width) => ({ width }))
      : [];

  return { containerRef, itemRef, boxes, isStacked };
}
