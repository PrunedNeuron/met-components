import type { FigureDescriptor } from "./figureDescriptor";
import type { FigureMetrics } from "./figureEvents";

/**
 * Typed Custom Element declarations - lets `document.querySelector("met-figure")`
 * (and friends) resolve to a real element type instead of the generic
 * `Element`, and lets `addEventListener` on any element resolve this
 * library's own custom events to their real `CustomEvent<Detail>` shape
 * instead of the generic `Event`. Consumed only by embedding TypeScript
 * code (this project's own source never needs it - see shared/hostEvents.ts,
 * which dispatches these by plain string, not through this map).
 *
 * Event names use the canonical "met-" prefix regardless of whether the
 * markup used the canonical tag or its permanent "wiki-" alias - both
 * register the identical implementation (see
 * custom-elements/defineMetElement.ts), so there is only ever one real
 * event identity to type here.
 */
declare global {
  interface HTMLElementTagNameMap {
    "met-figure": HTMLElement;
    "wiki-figure": HTMLElement;
    "met-figure-grid": HTMLElement;
    "wiki-figure-grid": HTMLElement;
    "met-math": HTMLElement;
    "wiki-math": HTMLElement;
    "met-tabs": HTMLElement & {
      activate?: (
        id: string,
        options?: { focus?: boolean; updateUrl?: boolean },
      ) => void;
    };
    "met-tab": HTMLElement;
    "met-cite": HTMLElement;
    "met-bibliography": HTMLElement;
    "met-reference": HTMLElement;
    "met-xref": HTMLElement;
  }

  interface HTMLElementEventMap {
    /** Fires when `<met-figure>`'s lightbox opens (click or a triggered `open()`). */
    "met-figure-open": CustomEvent<{ index: number }>;
    /** Fires once `<met-figure>`'s lightbox has fully closed (after its exit animation). */
    "met-figure-close": CustomEvent<{ index: number }>;
    /** Fires when `<met-figure-grid>`'s gallery lightbox opens on a given image index. */
    "met-figure-grid-open": CustomEvent<{ index: number }>;
    /** Fires once `<met-figure-grid>`'s gallery lightbox has fully closed. */
    "met-figure-grid-close": CustomEvent<{ index: number }>;
    /** Fires when the gallery lightbox navigates to a different image (prev/next, arrow keys). */
    "met-figure-grid-navigate": CustomEvent<{ index: number }>;
    /** Fires when `<met-math>` fails to render its `tex` expression. */
    "met-math-error": CustomEvent<{ message: string }>;
    /**
     * Fires whenever something would open a Figure's lightbox - a
     * FigureGrid that owns this Figure as a direct child calls
     * `preventDefault()` and opens its own shared gallery instead
     * (design.md §31). Cancelable.
     */
    "met-figure-request-open": CustomEvent<Record<string, never>>;
    /** Fires on a Figure's initial readiness and whenever its gallery-relevant resolved state changes (design.md §32). */
    "met-figure-state-change": CustomEvent<FigureDescriptor>;
    /** Fires once a Figure's underlying image's natural dimensions are known. */
    "met-figure-metrics": CustomEvent<FigureMetrics>;
  }
}
