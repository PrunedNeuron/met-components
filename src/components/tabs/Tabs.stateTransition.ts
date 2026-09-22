export type TabsActivationSource =
  | "pointer"
  | "keyboard"
  | "url"
  | "api"
  | "reveal";

export type TabCandidate = {
  id: string;
  disabled: boolean;
};

export type StateTransitionInput = {
  /** Every currently-discovered `<met-tab>` child, in document order. */
  candidates: readonly TabCandidate[];
  /** The currently-active tab id, if any (`undefined` on the very first resolution). */
  currentActive: string | undefined;
  /**
   * A fresh, real request to activate a specific tab right now - a
   * pointer click, a keyboard activation, an `activate()`/`active`
   * property call, a hash/`beforematch` reveal. `undefined` when this
   * call is not the result of any such request (e.g. the children list
   * itself changed and this is a re-resolution, not a user/API action).
   */
  requestedActive: string | undefined;
  /** The tab id the `active` prop/attribute is currently authored to, if any - the lowest-priority fallback (see this file's own header comment). */
  authoredActive: string | undefined;
};

export type StateTransitionResult = {
  /** The resolved active tab id, or `undefined` only when no enabled candidate exists at all (fail open to the stacked fallback - `Tabs.tsx`'s own concern, not this function's). */
  active: string | undefined;
  previous: string | undefined;
  /** Whether `active` genuinely differs from `currentActive` - the single gate for firing `met-tabs-change` (TABS.md §12's "no duplicate event on no-op selection"). */
  changed: boolean;
};

/**
 * The one pure function `<met-tabs>` ever changes "which tab is active"
 * through - pointer clicks, keyboard activation, the `active` property,
 * `activate()`, URL/hash changes, and children-list mutations all route
 * through this same function with different inputs, never a parallel
 * selection mechanism (TABS.md §11's own "avoid state loops between
 * reflected `active` attribute, React state, URL state, and mutation
 * callbacks... define one clear state transition function").
 *
 * Resolution order (TABS.md §11/§15, made concrete/total by separating
 * "a fresh explicit request" from "the author's static default" - the
 * brief's own illustrative 4-step list conflates these under one "current
 * vs. authored" umbrella, which is ambiguous for the ordinary case of a
 * user clicking a DIFFERENT tab than either of those):
 *
 *   1. `requestedActive`, if it resolves to a valid, ENABLED candidate -
 *      a fresh explicit request always wins. A request naming a disabled
 *      or nonexistent tab id falls through to the next step rather than
 *      being honored partially (TABS.md §15: "requested active tab
 *      disabled -> first/next enabled tab").
 *   2. `currentActive`, if it still resolves to a valid, enabled
 *      candidate - stability: a children-list change (a live-preview
 *      edit, a tab reordered) must not silently jump the selection back
 *      to the author's static `active="..."` value just because nothing
 *      new was explicitly requested this time.
 *   3. `authoredActive`, if it resolves to a valid, enabled candidate -
 *      the tiebreak used only on genuine first resolution (nothing is
 *      active yet, nothing was just requested) or once the previously-
 *      active tab has itself become invalid/disabled/removed.
 *   4. The first enabled candidate, in document order.
 *   5. `undefined` - no enabled candidate exists at all (every tab
 *      disabled, or no tabs). `Tabs.tsx` fails open to the stacked
 *      fallback rather than rendering a tablist with nothing selectable.
 */
export function resolveNextActive(
  input: StateTransitionInput,
): StateTransitionResult {
  const { candidates, currentActive, requestedActive, authoredActive } = input;

  const byId = new Map(
    candidates.map((candidate) => [candidate.id, candidate]),
  );
  const isValidEnabled = (id: string | undefined): id is string =>
    id !== undefined && byId.get(id)?.disabled === false;

  let active: string | undefined;
  if (isValidEnabled(requestedActive)) {
    active = requestedActive;
  } else if (isValidEnabled(currentActive)) {
    active = currentActive;
  } else if (isValidEnabled(authoredActive)) {
    active = authoredActive;
  } else {
    active = candidates.find((candidate) => !candidate.disabled)?.id;
  }

  return {
    active,
    previous: currentActive,
    changed: active !== currentActive,
  };
}
