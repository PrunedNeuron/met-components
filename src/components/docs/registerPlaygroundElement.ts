/**
 * On-demand Custom Element registration for the Storybook "Playground"
 * (`Playground.tsx`) only. Every other page in this Storybook renders the
 * plain React component directly (see preview.tsx's own comment on why) -
 * the Playground is the one place that needs the REAL `<met-figure>`/
 * `<met-figure-grid>`/`<met-math>`/`<met-carousel>`/`<met-carousel-slide>`
 * custom element, attributes and all, since the whole point is showing
 * exactly what real wiki markup produces. `carousel`'s "components"
 * content model has no leaf form at all - a real carousel only ever
 * exists as a container of `carousel-slide` light-DOM children, which is
 * exactly why `Playground.tsx` builds those children as real DOM nodes
 * too (see its own comment), not just this element's own attributes.
 *
 * Each `*.element.ts` module both defines the tag(s) AND is the real
 * production entry point bootstrap.ts lazily imports - reusing it here
 * (rather than re-registering by hand) means the Playground can never
 * silently drift from what a real page actually loads. `defineMetElement`
 * already guards against defining the same tag twice (see
 * `custom-elements/defineMetElement.ts`), so importing more than once
 * (e.g. two Playground instances on different pages both needing
 * "figure") is safe - this cache just avoids redundant import() calls,
 * not correctness.
 */

const IMPORTERS: Record<string, () => Promise<unknown>> = {
  figure: () => import("../figure/Figure.element"),
  "figure-grid": () => import("../figure-grid/FigureGrid.element"),
  math: () => import("../math/Math.element"),
  carousel: () => import("../carousel/Carousel.element"),
  "carousel-slide": () => import("../carousel-slide/CarouselSlide.element"),
};

export const PLAYGROUND_TAGS = Object.keys(IMPORTERS);

const pending = new Map<string, Promise<void>>();

export function ensurePlaygroundElementRegistered(name: string): Promise<void> {
  const importer = IMPORTERS[name];
  if (!importer) {
    return Promise.reject(
      new Error(
        `Unknown component "${name}" — expected one of: ${PLAYGROUND_TAGS.join(", ")}.`,
      ),
    );
  }
  let promise = pending.get(name);
  if (!promise) {
    promise = importer().then(() => undefined);
    pending.set(name, promise);
  }
  return promise;
}
