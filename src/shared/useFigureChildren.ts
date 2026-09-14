import { useLayoutEffect, useState } from "react";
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
 */
export function useFigureChildren(container: unknown): FigureChild[] {
  const host = (container as ShadowRoot | undefined)?.host;
  const [children, setChildren] = useState<FigureChild[]>([]);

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

    function sync() {
      const figureEls = Array.from(hostEl.children).filter(isFigureElement);
      const stillTracked = new Set(figureEls);
      for (const el of trackedElements) {
        if (!stillTracked.has(el)) restoreSlot(el);
      }
      trackedElements = figureEls;
      setChildren(
        figureEls.map((element) => ({
          element,
          slotName: slotNameFor(element),
          descriptor: getFigureDescriptor(element),
        })),
      );
    }

    function onStateChange(e: Event) {
      const target = e.target;
      if (target instanceof HTMLElement && isFigureElement(target)) {
        sync();
      }
    }

    hostEl.addEventListener(FIGURE_STATE_CHANGE_EVENT, onStateChange);
    const observer = new MutationObserver(sync);
    observer.observe(hostEl, { childList: true });
    sync();

    return () => {
      hostEl.removeEventListener(FIGURE_STATE_CHANGE_EVENT, onStateChange);
      observer.disconnect();
      for (const el of trackedElements) restoreSlot(el);
    };
  }, [host]);

  return children;
}
