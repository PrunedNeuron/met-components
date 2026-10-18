import { useLayoutEffect, useRef, useState } from "react";
import type { PropContractEntry } from "../contracts/componentContract";
import { figureContract } from "../contracts/figure.contract";
import { type FigureDescriptor, getFigureDescriptor } from "./figureDescriptor";
import { FIGURE_STATE_CHANGE_EVENT } from "./figureEvents";

// Derived from the Figure contract's own tag/aliases (the single source
// of truth for "what tag names does a Figure custom element register
// under" - see custom-elements/defineMetElement.ts, which reads this
// same contract to call customElements.define() for each one) rather
// than a second, independently-maintained literal list here - a future
// Figure alias needs changing in exactly one place.
const FIGURE_TAG_NAMES = new Set<string>([
  figureContract.tag,
  ...(figureContract.aliases ?? []),
]);

function isFigureElement(node: Element): node is HTMLElement {
  return FIGURE_TAG_NAMES.has(node.tagName.toLowerCase());
}

// propName -> kebab-case HTML attribute name, for every Figure prop that
// has one - the signal `applyFigureDefaults` below uses to tell "this
// child explicitly authored this prop" (an attribute is present) apart
// from "nothing has claimed it yet" (safe to inject a collection
// default into). Derived from the contract, not hand-maintained.
const FIGURE_PROP_ATTRIBUTES = new Map(
  (Object.entries(figureContract.props) as [string, PropContractEntry][])
    .filter(([, entry]) => entry.attribute !== false)
    .map(([key, entry]) => [key, entry.attribute as string]),
);

export type FigureChild = {
  element: HTMLElement;
  /** The private `slot` attribute assigned to this child - see below. */
  slotName: string;
  /** Populated once the child Figure has rendered at least once and reported its resolved state - see this hook's own comment on `getFigureDescriptor`. */
  descriptor: FigureDescriptor | undefined;
};

/**
 * Tracks a FigureGrid's slotted `<met-figure>`/`<wiki-figure>` light-DOM
 * children (design.md §31's slotted-composition grammar) - a nested
 * `<met-figure-grid><met-figure src="..."></met-figure>...</met-figure-grid>`
 * puts its Figure children in the grid's own light DOM, not passed as a
 * React prop: the custom-element adapter only ever renders React inside
 * the Shadow root (see custom-elements/defineMetElement.ts), so
 * discovering and reacting to actual light-DOM children needs real DOM
 * APIs here, not a React children prop.
 *
 * Assigns each figure child a private, stable `slot` attribute so
 * FigureGrid's own render can project it through a matching named
 * `<slot>`, itself wrapped in its own `<li>` - the standard technique for
 * "one wrapper element per slotted item", since a single unnamed `<slot>`
 * would project every child into one place with no way to interpose
 * per-item markup around each one individually. The name is otherwise
 * meaningless and never read back - a plain incrementing counter, stable
 * for as long as a given element stays a tracked child.
 *
 * Each child's `descriptor` is read directly from
 * `figureDescriptor.ts`'s shared, durable `getFigureDescriptor()` - not
 * accumulated only from `met-figure-state-change` events observed after
 * this hook's own listener attached. That distinction matters: Figure and
 * FigureGrid are independently lazy-loaded custom elements, so a child
 * upgrading (and dispatching its very first state) before its parent
 * FigureGrid has even connected is a normal, common ordering, not an edge
 * case - an events-only design would permanently miss that child's
 * descriptor, having no way to learn it after the one event carrying it
 * already came and went unheard. Reading the durable record directly on
 * every `sync()` call (including the very first one, for children already
 * present when this hook mounts) makes the result correct regardless of
 * upgrade order; the event's only remaining job here is telling an
 * already-mounted hook "re-read now, something changed" - see
 * `onStateChange` below. A child's slot still renders immediately either
 * way (from the child rendering itself), independent of whether its
 * descriptor is known yet.
 *
 * `container` is FigureGrid's own injected ShadowRoot (its `.host` is
 * FigureGrid's actual custom element, whose light-DOM children are these
 * figures) - `undefined` (the plain-React-component case, no real custom
 * element) means there is no light DOM to inspect at all, so this returns
 * an empty list rather than throwing.
 *
 * Uses `useLayoutEffect`, not `useEffect`: the initial sync (assigning
 * slot names, discovering whichever children are already in the DOM)
 * must land before the browser's first paint, or a page that's pure
 * slotted composition (no legacy `images` fallback) would flash
 * FigureGrid's "no images provided" empty state for one frame before
 * catching up to the children that were there all along.
 *
 * Slot ownership: assigning a child a private `slot` name is a real,
 * visible mutation of author-controlled DOM state (an authored
 * `slot="..."` on that same element, however unlikely, would be
 * clobbered). The original authored value (or its absence) is recorded
 * before the first overwrite and restored the moment this hook stops
 * tracking that element - removed from the light DOM (caught by the
 * MutationObserver-driven `sync()` below), or this FigureGrid itself
 * disconnecting/unmounting (the effect cleanup) - so the internal
 * slotting mechanism never permanently mutates a child beyond this
 * FigureGrid's own ownership of it.
 *
 * `figureDefaults` (design.md's FigureGrid collection-default model -
 * see `figure-grid/figureDefaults.schema.ts`) is applied to every
 * tracked child here too, for exactly the reason slot assignment already
 * needs its own careful ownership bookkeeping: this hook is directly
 * mutating a real custom element it doesn't own. For each key present in
 * `figureDefaults`, a child only ever receives the injected value when
 * nothing more specific has already claimed that prop - no authored HTML
 * attribute for it, and no JS property value that isn't something THIS
 * hook itself injected on a previous pass (`injectedByElement` records
 * what we set and its value, so a later pass can tell "we set this, and
 * nothing has overridden it since" apart from "someone else claimed this
 * after we set it"). This is what gives the precedence design.md
 * specifies - Figure built-in < runtime Figure default < FigureGrid
 * `figureDefaults` < the child's own explicit value - its "explicit
 * always wins, and wins durably" half: an explicit value written at any
 * point (before or after this hook first ran) is never clobbered on a
 * later pass. A key this hook previously injected that `figureDefaults`
 * no longer mentions is reverted back to unset (unless something else
 * has since claimed it), the same restoration principle slot ownership
 * already follows. Since real custom elements replay a pre-upgrade
 * property assignment once they actually upgrade (`upgradeProperty.ts`),
 * this works correctly even for a child that hasn't upgraded yet when
 * this hook first discovers it.
 */
export function useFigureChildren(
  container: unknown,
  figureDefaults?: Readonly<Record<string, unknown>>,
): FigureChild[] {
  const host = (container as ShadowRoot | undefined)?.host;
  const [children, setChildren] = useState<FigureChild[]>([]);
  // Read from inside sync()/applyFigureDefaults() without needing
  // `figureDefaults` in the outer effect's own dependency array below -
  // that array intentionally stays `[host]` only, so a `figureDefaults`
  // change never tears down and rebuilds the MutationObserver/event
  // listener/slot bookkeeping this effect also owns (which would cause
  // real, visible churn - e.g. transiently restoring and reassigning
  // every child's slot attribute - for a change that has nothing to do
  // with slotting at all).
  const figureDefaultsRef = useRef(figureDefaults);
  figureDefaultsRef.current = figureDefaults;
  // Set by the main effect below to its own `sync`, so the separate
  // `figureDefaults`-reacting effect further down can trigger a full
  // re-application without needing its own copy of the tracking state.
  const resyncRef = useRef<() => void>(() => {});

  useLayoutEffect(() => {
    if (!(host instanceof HTMLElement)) {
      setChildren([]);
      return;
    }
    // A locally narrowed alias: TS's control-flow narrowing of the
    // closed-over `host` above doesn't persist inside sync()/observer
    // callbacks defined further down, even though `host` is a `const`
    // that genuinely cannot change within this effect's lifetime.
    const hostEl = host;

    const slotNames = new WeakMap<HTMLElement, string>();
    // The element's own authored `slot` attribute value at the moment
    // this hook first touches it - `null` means "had no slot attribute
    // at all", a real, distinct state from an authored empty string.
    const originalSlotValues = new WeakMap<HTMLElement, string | null>();
    let nextSlotId = 0;
    let trackedElements: HTMLElement[] = [];

    function slotNameFor(el: HTMLElement): string {
      let name = slotNames.get(el);
      if (!name) {
        name = `met-figure-grid-item-${nextSlotId++}`;
        slotNames.set(el, name);
        originalSlotValues.set(el, el.getAttribute("slot"));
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
    }

    // What this hook itself last injected into each child, per prop key -
    // see this hook's own header comment on `figureDefaults`. A `Map`
    // (not just a `Set` of owned keys) specifically so a later pass can
    // compare "the value now" against "the value we set" to tell a
    // still-ours default apart from one something else has since
    // overridden.
    const injectedByElement = new WeakMap<HTMLElement, Map<string, unknown>>();

    function applyFigureDefaultsTo(el: HTMLElement): void {
      const defaults = figureDefaultsRef.current;
      const elAsProps = el as unknown as Record<string, unknown>;
      const injected = injectedByElement.get(el) ?? new Map<string, unknown>();

      for (const [key, value] of Object.entries(defaults ?? {})) {
        const attrName = FIGURE_PROP_ATTRIBUTES.get(key);
        // Computed BEFORE the attribute check below, and used to gate it
        // too - not just the property-assignment case further down. Most
        // Figure props reflect a JS property assignment back to their
        // HTML attribute by default (shouldReflectToAttribute() in
        // defineMetElement.ts - only json-kind props don't), so THIS
        // hook's own `elAsProps[key] = value` injection a few lines below
        // routinely causes the attribute to appear on its own, with no
        // author involved at all. Without this guard, the very next
        // sync() pass (triggered by the child re-rendering and re-
        // dispatching met-figure-state-change once the reflected
        // attribute change propagates back through its own resolution)
        // would see `el.hasAttribute(attrName)` now true, mistake our own
        // reflected value for authored input, and permanently drop
        // ownership - leaving that value stuck forever even after
        // figureDefaults changes or stops mentioning this key, since a
        // key no longer in `injected` is never reverted below either. The
        // property value (not the attribute) is the reliable signal:
        // reflection updates the ATTRIBUTE from a property write, never
        // the reverse, so as long as the current property value still
        // equals exactly what we last set, this is still our own
        // injection wearing a reflected attribute, not genuine authoring.
        const currentValue = elAsProps[key];
        const stillOurs =
          injected.has(key) && currentValue === injected.get(key);
        if (attrName && el.hasAttribute(attrName) && !stillOurs) {
          // Explicitly authored via HTML attribute - never touch, and
          // stop considering it ours even if we injected it before this
          // attribute was added (a legitimate later authoring change).
          injected.delete(key);
          continue;
        }
        if (currentValue !== undefined && !stillOurs) {
          // Something else (a direct JS property assignment this hook
          // didn't make) already claimed this prop - leave it alone.
          injected.delete(key);
          continue;
        }
        if (currentValue !== value) elAsProps[key] = value;
        injected.set(key, value);
      }

      // A key this hook injected on a previous pass that `defaults` no
      // longer mentions - revert it back to unset, unless something else
      // has since claimed it (in which case it's no longer ours to
      // revert at all).
      for (const [key, lastValue] of injected) {
        if (defaults && key in defaults) continue;
        if (elAsProps[key] === lastValue) elAsProps[key] = undefined;
        injected.delete(key);
      }

      if (injected.size > 0) injectedByElement.set(el, injected);
      else injectedByElement.delete(el);
    }

    function revertFigureDefaults(el: HTMLElement): void {
      const injected = injectedByElement.get(el);
      if (!injected) return;
      const elAsProps = el as unknown as Record<string, unknown>;
      for (const [key, lastValue] of injected) {
        if (elAsProps[key] === lastValue) elAsProps[key] = undefined;
      }
      injectedByElement.delete(el);
    }

    function sync() {
      const figureEls = Array.from(hostEl.children).filter(isFigureElement);
      const stillTracked = new Set(figureEls);
      for (const el of trackedElements) {
        if (!stillTracked.has(el)) {
          restoreSlot(el);
          revertFigureDefaults(el);
        }
      }
      trackedElements = figureEls;
      for (const el of figureEls) applyFigureDefaultsTo(el);
      const next = figureEls.map((element) => ({
        element,
        slotName: slotNameFor(element),
        descriptor: getFigureDescriptor(element),
      }));
      // Keeps the previous array when nothing changed (descriptors are
      // cached per element, so identity means unchanged), so the grid does
      // not re-render - and re-run its layout - for a no-op sync.
      setChildren((prev) =>
        prev.length === next.length &&
        prev.every(
          (child, i) =>
            child.element === next[i]?.element &&
            child.slotName === next[i]?.slotName &&
            child.descriptor === next[i]?.descriptor,
        )
          ? prev
          : next,
      );
    }

    resyncRef.current = sync;

    // Every child fires a state change on mount and again when its image
    // loads. Only that child's entry can have changed, so an already
    // tracked child is refreshed on its own - not a full O(children) sync
    // (re-applying defaults to every child) per event. React batches the
    // resulting renders within the task.
    function onStateChange(e: Event) {
      const target = e.target;
      if (!(target instanceof HTMLElement) || !isFigureElement(target)) return;
      if (!trackedElements.includes(target)) {
        sync();
        return;
      }
      applyFigureDefaultsTo(target);
      const descriptor = getFigureDescriptor(target);
      const slotName = slotNameFor(target);
      setChildren((prev) => {
        const i = prev.findIndex((child) => child.element === target);
        const current = prev[i];
        if (
          !current ||
          (current.descriptor === descriptor && current.slotName === slotName)
        )
          return prev;
        const next = [...prev];
        next[i] = { element: target, slotName, descriptor };
        return next;
      });
    }

    hostEl.addEventListener(FIGURE_STATE_CHANGE_EVENT, onStateChange);
    const observer = new MutationObserver(sync);
    observer.observe(hostEl, { childList: true });
    sync();

    return () => {
      hostEl.removeEventListener(FIGURE_STATE_CHANGE_EVENT, onStateChange);
      observer.disconnect();
      for (const el of trackedElements) {
        restoreSlot(el);
        revertFigureDefaults(el);
      }
    };
  }, [host]);

  // Reacts to figureDefaults content changing on its own, by CONTENT, not
  // object identity - `sync()` (called through `resyncRef.current`) both
  // calls `setChildren` and is triggered whenever `figureDefaults`'s
  // reference changes, which together make a plain reference-identity
  // dependency array ([figureDefaults]) a genuine infinite-loop risk, not
  // just wasted work: FigureGrid.tsx already memoizes the object it
  // passes down keyed on ITS OWN raw prop, but nothing here can assume
  // every possible caller does the same (a caller passing a fresh inline
  // object literal every render is a normal, valid React usage pattern,
  // not a bug in the caller) - a fresh reference with IDENTICAL content
  // would otherwise still re-trigger this effect, call setChildren again,
  // cause a re-render, produce another fresh reference, and loop forever
  // (caught by a real failing test before this signature comparison was
  // added). Comparing a cheap JSON signature instead of the reference
  // itself makes this robust to caller-side object-identity churn: only
  // a genuine content change ever calls `resyncRef.current()` again.
  // `figureDefaults`'s values are already validated to plain JSON-safe
  // primitives (figureDefaults.schema.ts), so JSON.stringify is a safe,
  // deterministic signature for this specific shape (unlike an arbitrary
  // object, which could contain functions/cycles/symbols).
  const lastAppliedSignatureRef = useRef<string | undefined>(undefined);
  useLayoutEffect(() => {
    const signature = figureDefaults
      ? JSON.stringify(figureDefaults)
      : undefined;
    if (signature === lastAppliedSignatureRef.current) return;
    lastAppliedSignatureRef.current = signature;
    resyncRef.current();
  }, [figureDefaults]);

  return children;
}
