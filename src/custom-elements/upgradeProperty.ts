/**
 * The standard "upgrade property" pattern (see MDN's Custom Elements
 * guide and Google's Custom Elements best-practices article) - see
 * design.md §11 / implementation.md's "pre-upgrade property replay".
 *
 * A page can assign a property to a custom-element tag before its
 * definition has loaded (this project's own lazy-loading bootstrap
 * guarantees exactly this ordering is possible - see bootstrap.ts):
 *
 *   const el = document.createElement("met-figure");
 *   el.lightbox = true;      // <- ordinary own data property for now
 *   document.body.appendChild(el);
 *   // ...later, once the "met-figure" chunk loads...
 *   customElements.define("met-figure", MetFigureElement);
 *
 * Before the class's accessor is defined, `el.lightbox = true` just sets
 * a plain own data property (there's no class yet to intercept it).
 * Once `defineMetElement`'s constructor later calls
 * `Object.defineProperty(this, "lightbox", { get, set })`, that own data
 * property would normally win over ANY later-defined accessor of the
 * same name being unreachable - `Object.defineProperty` overwrites own
 * properties by design, but only if the constructor reads the old value
 * out *first*. This helper does exactly that: capture the value, delete
 * the temporary own property so `defineProperty` can install the real
 * accessor cleanly, and return the captured value so the constructor can
 * reassign it through the new setter (routing it through normal
 * attribute-reflection/render logic, rather than leaving it silently
 * dropped).
 */
export function upgradeProperty(
  instance: HTMLElement,
  propName: string,
): unknown {
  if (!Object.hasOwn(instance, propName)) return undefined;
  const value = (instance as unknown as Record<string, unknown>)[propName];
  delete (instance as unknown as Record<string, unknown>)[propName];
  return value;
}
