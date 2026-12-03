/**
 * The one canonical map of "component name" -> "lazy import of its real
 * `*.element.ts` production entry point". The docs builder's preview
 * (builder/Preview.tsx) registers exactly the tags a document uses through
 * it, so the docs load the same modules a real page does, on demand, the
 * way `bootstrap.ts` does - never a second registration path.
 *
 * Hand-maintained because a dynamic `import()` specifier must be a static
 * string for bundlers to split each component into its own lazy chunk.
 * docsCoverage.test.ts fails if it drifts from the registry.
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
  "project-header": () => import("../project-header/ProjectHeader.element"),
  "project-section": () => import("../project-section/ProjectSection.element"),
  hero: () => import("../hero/Hero.element"),
  "logo-grid": () => import("../logo-grid/LogoGrid.element"),
  seo: () => import("../seo/Seo.element"),
  section: () => import("../section/Section.element"),
  "project-body": () => import("../project-section/ProjectSection.element"),
  "project-references": () =>
    import("../project-section/ProjectSection.element"),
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
