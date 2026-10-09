/**
 * The one canonical map of "component name" -> "lazy import of its real
 * `*.element.ts` production entry point" - shared by everything in this
 * docs layer that needs to register/mount a REAL, registered custom
 * element rather than a plain React component: `registerPlaygroundElement.ts`
 * (the Playground's on-demand registration) and `RealElement.tsx` (live,
 * non-editable demos elsewhere - FigureGrid's nested-children form,
 * Carousel, and CaseStudies.mdx - that still need a genuine Shadow-DOM
 * host, not a simplified React stand-in). Each `*.element.ts` module both
 * defines the tag AND is the real production entry point `bootstrap.ts`
 * lazily imports, so reusing it here (rather than re-registering by hand,
 * or maintaining a second list of component names) means neither consumer
 * can silently drift from what a real page actually loads.
 *
 * This is itself still a hand-maintained list (unlike `src/contracts/registry.ts`,
 * it can't be derived automatically - a dynamic `import()` specifier can't
 * be computed from a contract's `name` field without breaking every
 * bundler's static import analysis, which is what makes each of these its
 * own real, independently-lazy chunk in the first place). Adding a new
 * public component therefore still needs one line here - but only here;
 * every consumer below reads this one map instead of hardcoding its own.
 */
export const ELEMENT_IMPORTERS: Record<string, () => Promise<unknown>> = {
  figure: () => import("../figure/Figure.element"),
  "figure-grid": () => import("../figure-grid/FigureGrid.element"),
  math: () => import("../math/Math.element"),
  carousel: () => import("../carousel/Carousel.element"),
  "carousel-slide": () => import("../carousel-slide/CarouselSlide.element"),
  tabs: () => import("../tabs/Tabs.element"),
  tab: () => import("../tab/Tab.element"),
  text: () => import("../text/Text.element"),
  project: () => import("../project/Project.element"),
  cite: () => import("../cite/Cite.element"),
  bibliography: () => import("../bibliography/Bibliography.element"),
  reference: () => import("../reference/Reference.element"),
  xref: () => import("../xref/Xref.element"),
  "card-grid": () => import("../card-grid/CardGrid.element"),
  card: () => import("../card/Card.element"),
  "card-section": () => import("../card-section/CardSection.element"),
  table: () => import("../table/Table.element"),
};

export const ELEMENT_TAGS = Object.keys(ELEMENT_IMPORTERS);

const pending = new Map<string, Promise<void>>();

/** Registers one component's real custom element, once, cached. */
export function ensureElementRegistered(name: string): Promise<void> {
  const importer = ELEMENT_IMPORTERS[name];
  if (!importer) {
    return Promise.reject(
      new Error(
        `Unknown component "${name}" — expected one of: ${ELEMENT_TAGS.join(", ")}.`,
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

/** Registers several components at once (a container plus its child tags, say). */
export function ensureElementsRegistered(names: string[]): Promise<void> {
  return Promise.all(names.map(ensureElementRegistered)).then(() => undefined);
}
