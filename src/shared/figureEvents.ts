import type { FigureDescriptor } from "./figureDescriptor";
import { dispatchHostEvent } from "./hostEvents";

/**
 * Figure's browser-level event contract for parent/child coordination
 * (design.md Part VI) - a Figure never knows whether it's standalone or
 * a FigureGrid item, so it only ever emits these; a listening parent
 * (FigureGrid, once its own slotted-composition phase lands) decides
 * what they mean for it.
 *
 * `met-figure-request-open` is the one INTERCEPTABLE event: Figure fires
 * it whenever something would open its lightbox, and only actually
 * opens it if nothing called `preventDefault()`. A FigureGrid that owns
 * this Figure as a direct child intercepts it and opens its own shared
 * gallery at this Figure's index instead - see
 * `dispatchRequestOpen`/Figure.tsx's own `onOpen` handler.
 *
 * `met-figure-state-change` and `met-figure-metrics` are plain
 * notifications (not cancelable) - see `FigureDescriptor`/
 * `FigureMetrics` below for their `detail` shapes.
 *
 * These are new, additive events; Figure's existing
 * `met-figure-open`/`met-figure-close` (dispatched by
 * `shared/useLightboxState.ts`, not from here) remain unchanged.
 */
export const FIGURE_REQUEST_OPEN_EVENT = "met-figure-request-open";
export const FIGURE_STATE_CHANGE_EVENT = "met-figure-state-change";
export const FIGURE_METRICS_EVENT = "met-figure-metrics";

export type FigureMetrics = {
  naturalWidth: number;
  naturalHeight: number;
  aspectRatio: number;
};

/**
 * Fires the cancelable open request and reports whether the caller
 * should proceed with its own default action (open its own lightbox) -
 * `true` when nothing intercepted it (including the plain-React-
 * component case with no real custom-element `container`, where there
 * is no interception mechanism to defer to at all).
 */
export function dispatchRequestOpen(container: unknown): boolean {
  return dispatchHostEvent(container, FIGURE_REQUEST_OPEN_EVENT, {}, true);
}

export function dispatchStateChange(
  container: unknown,
  descriptor: FigureDescriptor,
): void {
  dispatchHostEvent(container, FIGURE_STATE_CHANGE_EVENT, descriptor);
}

export function dispatchMetrics(
  container: unknown,
  metrics: FigureMetrics,
): void {
  dispatchHostEvent(container, FIGURE_METRICS_EVENT, metrics);
}
