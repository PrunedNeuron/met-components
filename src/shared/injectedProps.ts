/**
 * Which of a host's props hold a value something other than its author
 * gave it: the site's runtime configuration (defineMetElement's
 * auto-injected defaults) or a `<met-card-grid card-defaults>`. A component
 * that ranks its sources - `<met-card preset>` beats injected defaults but
 * never an authored value - asks here. Tiny and dependency-free.
 */
const fromGrid = new WeakMap<HTMLElement, ReadonlyMap<string, unknown>>();
const fromRuntime = new WeakMap<HTMLElement, ReadonlySet<string>>();

/** The values a parent injected, by prop (the parent's live bookkeeping). */
export function setParentInjectedProps(
  host: HTMLElement,
  injected: ReadonlyMap<string, unknown> | undefined,
): void {
  if (injected && injected.size > 0) fromGrid.set(host, injected);
  else fromGrid.delete(host);
}

/** The props the runtime configuration filled in for this render. */
export function setRuntimeInjectedProps(
  host: HTMLElement,
  keys: ReadonlySet<string>,
): void {
  if (keys.size > 0) fromRuntime.set(host, keys);
  else fromRuntime.delete(host);
}

/** Whether `value`, the host's current `key` prop, was injected rather than authored. */
export function isInjectedProp(
  host: HTMLElement,
  key: string,
  value: unknown,
): boolean {
  if (fromRuntime.get(host)?.has(key)) return true;
  const parent = fromGrid.get(host);
  return (
    parent !== undefined && parent.has(key) && Object.is(parent.get(key), value)
  );
}
