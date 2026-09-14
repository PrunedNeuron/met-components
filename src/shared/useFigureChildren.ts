import { useLayoutEffect, useState } from "react";
import type { FigureDescriptor } from "./figureDescriptor";
import { FIGURE_STATE_CHANGE_EVENT } from "./figureEvents";

const FIGURE_TAG_NAMES = new Set(["met-figure", "wiki-figure"]);

function isFigureElement(node: Element): node is HTMLElement {
  return FIGURE_TAG_NAMES.has(node.tagName.toLowerCase());
}

export type FigureChild = {
  element: HTMLElement;
  /** The private `slot` attribute assigned to this child - see below. */
  slotName: string;
  /** Populated once the child's own `met-figure-state-change` has fired at least once - see this hook's own comment. */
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
 * Descriptors populate asynchronously as each child's own
 * `met-figure-state-change` bubbles up (see figureEvents.ts - a child
 * reports this on mount and whenever its own resolved state changes), so
 * a child's slot renders immediately (from the child rendering itself)
 * even before `descriptor` here is known; only the gallery-relevant data
 * a listening FigureGrid needs (for its shared lightbox) arrives a render
 * or two later. `container` is FigureGrid's own injected ShadowRoot (its
 * `.host` is FigureGrid's actual custom element, whose light-DOM children
 * are these figures) - `undefined` (the plain-React-component case, no
 * real custom element) means there is no light DOM to inspect at all, so
 * this returns an empty list rather than throwing.
 *
 * Uses `useLayoutEffect`, not `useEffect`: the initial sync (assigning
 * slot names, discovering whichever children are already in the DOM)
 * must land before the browser's first paint, or a page that's pure
 * slotted composition (no legacy `images` fallback) would flash
 * FigureGrid's "no images provided" empty state for one frame before
 * catching up to the children that were there all along.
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

    const descriptors = new WeakMap<HTMLElement, FigureDescriptor>();
    const slotNames = new WeakMap<HTMLElement, string>();
    let nextSlotId = 0;

    function slotNameFor(el: HTMLElement): string {
      let name = slotNames.get(el);
      if (!name) {
        name = `met-figure-grid-item-${nextSlotId++}`;
        slotNames.set(el, name);
      }
      if (el.getAttribute("slot") !== name) el.setAttribute("slot", name);
      return name;
    }

    function sync() {
      const figureEls = Array.from(hostEl.children).filter(isFigureElement);
      setChildren(
        figureEls.map((element) => ({
          element,
          slotName: slotNameFor(element),
          descriptor: descriptors.get(element),
        })),
      );
    }

    function onStateChange(e: Event) {
      const event = e as CustomEvent<FigureDescriptor>;
      const target = event.target;
      if (target instanceof HTMLElement && isFigureElement(target)) {
        descriptors.set(target, event.detail);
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
    };
  }, [host]);

  return children;
}
