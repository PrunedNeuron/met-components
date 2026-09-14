/**
 * Dispatches a bubbling, composed `CustomEvent` on the actual custom
 * element host (`<met-figure>`, `<met-figure-grid>`, `<met-math>`), so
 * page-level integration code can listen the normal DOM way:
 *
 *   document.querySelector("met-figure")
 *     .addEventListener("met-figure-open", (e) => { ... e.detail.index ... });
 *
 * `container` is the `ShadowRoot` the custom-element adapter automatically
 * injects as a `container` prop into every component it wraps
 * (unconditionally, in its constructor - see
 * custom-elements/defineMetElement.ts) - `.host` is the actual custom
 * element. This is a plain object at runtime, not part
 * of Figure/FigureGrid/Math's public TypeScript prop types (so it never
 * shows up in Storybook's auto-generated Controls table - see each
 * component's `.stories.tsx` `argTypes` override) - deliberately an
 * internal wiring detail, not a documented prop.
 *
 * A safe no-op when the component is used directly as a plain React
 * component (Storybook, a future non-custom-element embedding, tests) -
 * `container` is simply undefined there, since nothing injects it.
 * `composed: true` lets the event cross the shadow boundary so listeners
 * on the light DOM (an ordinary wiki page) receive it; `bubbles: true`
 * lets it be caught via event delegation on an ancestor, not only the
 * element itself.
 */
export function dispatchHostEvent(
  container: unknown,
  type: string,
  detail: Record<string, unknown>,
): void {
  const host = (container as ShadowRoot | undefined)?.host;
  if (!(host instanceof HTMLElement)) return;
  host.dispatchEvent(
    new CustomEvent(type, { detail, bubbles: true, composed: true }),
  );
}
