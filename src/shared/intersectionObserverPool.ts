/**
 * A shared `IntersectionObserver` per distinct `threshold` value, instead
 * of one observer per Figure/FigureGrid-item instance
 * (`useEntranceAnimation.ts`'s only consumer today - a grid of 50 images
 * with entrance animation enabled used to mean 50 separate observers, all
 * watching the same viewport with identical options).
 *
 * Pooled by threshold (not a single global observer) because
 * `IntersectionObserver`'s options are fixed at construction - a future
 * caller with a different threshold still gets its own correctly-
 * configured observer, sharing nothing with (and not interfering with)
 * this one. Every current call site uses the same fixed threshold
 * (0.15), so in practice this is exactly one shared observer today.
 *
 * One-shot only, matching `useEntranceAnimation`'s own "reveal once, then
 * stop watching" behavior - `observeOnce` unobserves (and forgets) an
 * element the moment it intersects, or immediately if the caller
 * unmounts/disposes first. There is no general-purpose "keep watching"
 * mode here; this module exists specifically for that one shape of
 * consumer, not as a general IntersectionObserver wrapper.
 */

type Callback = () => void;

const observersByThreshold = new Map<number, IntersectionObserver>();
const callbacksByElement = new WeakMap<Element, Callback>();

function getPooledObserver(threshold: number): IntersectionObserver {
  const existing = observersByThreshold.get(threshold);
  if (existing) return existing;

  const observer = new IntersectionObserver(
    (entries) => {
      for (const entry of entries) {
        if (!entry.isIntersecting) continue;
        const callback = callbacksByElement.get(entry.target);
        if (!callback) continue;
        callbacksByElement.delete(entry.target);
        observer.unobserve(entry.target);
        callback();
      }
    },
    { threshold },
  );
  observersByThreshold.set(threshold, observer);
  return observer;
}

/**
 * Watches `el` on the shared observer for `threshold`, calling
 * `onIntersect` (at most once) the first time it becomes intersecting.
 * Returns a disposer - call it on unmount/cleanup to stop watching
 * early (a component that unmounts before ever scrolling into view must
 * not leak its registration, or leave a callback that could fire after
 * the component is gone).
 */
export function observeOnce(
  el: Element,
  threshold: number,
  onIntersect: Callback,
): () => void {
  const observer = getPooledObserver(threshold);
  callbacksByElement.set(el, onIntersect);
  observer.observe(el);

  return () => {
    callbacksByElement.delete(el);
    observer.unobserve(el);
  };
}

/**
 * Test-only: disconnects and forgets every pooled observer, so a test
 * that swaps in its own `window.IntersectionObserver` stub (see
 * useEntranceAnimation.test.tsx) gets a genuinely fresh pooled instance
 * built from ITS OWN stub, rather than reusing whichever real/stub
 * constructor happened to build the very first observer this module-level
 * pool ever created. Never called from production code - the pool is
 * meant to persist for the page's whole lifetime there.
 */
export function __resetIntersectionObserverPoolForTests(): void {
  for (const observer of observersByThreshold.values()) {
    observer.disconnect();
  }
  observersByThreshold.clear();
}
