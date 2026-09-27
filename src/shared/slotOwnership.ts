/**
 * The narrow, genuinely-shared primitive behind `useFigureChildren`'s own
 * `slotNameFor`/`restoreSlot` bookkeeping (see that hook's own comment),
 * extracted for two new consumers (`met-card`'s section tracker,
 * `met-card-grid`'s card tracker) that need the identical mechanics:
 * assigning a light-DOM child a stable, private, owner-specific `slot`
 * attribute, and restoring its original authored value (or absence)
 * once the owner stops tracking it.
 *
 * Deliberately does NOT know about descriptors, defaults, sorting, or
 * MutationObserver policy - those stay consumer-specific
 * (`useFigureChildren`, `useCardSections`, `CardGrid.element.ts`'s own
 * card tracker), each of which owns its own discovery/reactivity logic
 * on top of this. `useFigureChildren` itself is intentionally left
 * untouched rather than refactored onto this - see the approved plan's
 * "narrow extraction only" decision.
 */
export type SlotOwnership = {
  /** Assigns (or returns the already-assigned) private slot name for `el`, recording its original authored `slot` value the first time. */
  slotNameFor: (el: HTMLElement) => string;
  /** Restores `el`'s original authored `slot` value (or removes the attribute if it had none) and forgets this element. */
  restoreSlot: (el: HTMLElement) => void;
  /** Restores every element this instance currently owns - call on teardown/disconnect. */
  restoreAll: () => void;
};

/**
 * Module-level, monotonically increasing - gives every
 * `createSlotOwnership` call its own genuinely unique owner id, even when
 * two owners share the identical `namePrefix` string (e.g. two separate
 * `<met-card>` instances, each calling `createSlotOwnership("met-card-
 * section-slot")` independently). Without this, both owners' internal
 * per-call counters started at the same 0, so their generated slot NAMES
 * were identical strings - harmless in practice today only because slot
 * matching is host-scoped (a light child's `slot="x"` only ever matches
 * ITS OWN host's shadow `<slot name="x">`, never an unrelated host's),
 * but that made this file's own documented guarantee below
 * ("never collide") false as literally written. This closes that gap for
 * real, rather than weakening the guarantee to describe the coincidence
 * it happened to rely on.
 */
let nextOwnerId = 0;

/**
 * `namePrefix` distinguishes one owner's private slot names from
 * another's (e.g. `"met-card-section-slot"` vs `"met-card-grid-item"`) -
 * two independent `createSlotOwnership` instances never collide, even if
 * they happen to track overlapping elements (they don't in practice, but
 * nothing here relies on that) AND even if they share the same
 * `namePrefix` (see `nextOwnerId` above).
 */
export function createSlotOwnership(namePrefix: string): SlotOwnership {
  const ownerId = nextOwnerId++;
  const slotNames = new WeakMap<HTMLElement, string>();
  // The element's own authored `slot` attribute value at the moment this
  // owns it first touches it - `null` means "had no slot attribute at
  // all", a real, distinct state from an authored empty string.
  const originalSlotValues = new WeakMap<HTMLElement, string | null>();
  const owned = new Set<HTMLElement>();
  let nextId = 0;

  function slotNameFor(el: HTMLElement): string {
    let name = slotNames.get(el);
    if (!name) {
      name = `${namePrefix}-${ownerId}-${nextId++}`;
      slotNames.set(el, name);
      originalSlotValues.set(el, el.getAttribute("slot"));
      owned.add(el);
    }
    if (el.getAttribute("slot") !== name) el.setAttribute("slot", name);
    return name;
  }

  function restoreSlot(el: HTMLElement): void {
    const original = originalSlotValues.get(el);
    if (original === null || original === undefined) {
      el.removeAttribute("slot");
    } else {
      el.setAttribute("slot", original);
    }
    originalSlotValues.delete(el);
    slotNames.delete(el);
    owned.delete(el);
  }

  function restoreAll(): void {
    for (const el of owned) restoreSlot(el);
  }

  return { slotNameFor, restoreSlot, restoreAll };
}
