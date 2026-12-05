import { bibliographyContract } from "./bibliography.contract";
import { cardContract } from "./card.contract";
import { cardGridContract } from "./card-grid.contract";
import { cardSectionContract } from "./card-section.contract";
import { carouselContract } from "./carousel.contract";
import { carouselSlideContract } from "./carousel-slide.contract";
import { citeContract } from "./cite.contract";
import type { ComponentContract } from "./componentContract";
import { figureContract } from "./figure.contract";
import { figureGridContract } from "./figure-grid.contract";
import { heroContract } from "./hero.contract";
import { logoContract } from "./logo.contract";
import { logoGridContract } from "./logo-grid.contract";
import { mathContract } from "./math.contract";
import { projectContract } from "./project.contract";
import { projectBodyContract } from "./project-body.contract";
import { projectHeaderContract } from "./project-header.contract";
import { projectReferencesContract } from "./project-references.contract";
import { projectSectionContract } from "./project-section.contract";
import { referenceContract } from "./reference.contract";
import { sectionContract } from "./section.contract";
import { seoContract } from "./seo.contract";
import { slideContract } from "./slide.contract";
import { sliderContract } from "./slider.contract";
import { tabContract } from "./tab.contract";
import { tableContract } from "./table.contract";
import { tableBodyContract } from "./table-body.contract";
import { tableCellContract } from "./table-cell.contract";
import { tableFootContract } from "./table-foot.contract";
import { tableHeadContract } from "./table-head.contract";
import { tableRowContract } from "./table-row.contract";
import { tabsContract } from "./tabs.contract";
import { textContract } from "./text.contract";
import { xrefContract } from "./xref.contract";

/**
 * The one canonical, deterministically-ordered list of every component
 * contract this library ships - the single place that actually knows
 * "these are all the components" (design.md's "contracts are the source
 * of truth" invariant, taken to its logical conclusion). Before this
 * existed, `scripts/generate-component-manifest.mjs` and
 * `scripts/generate-editor-metadata.mjs` each independently hardcoded the
 * same `Promise.all([figureContract, figureGridContract, mathContract])`
 * import list - harmless while true, but a real risk the moment a fourth
 * component is added and only one of the two scripts gets updated,
 * silently leaving that component out of either the DokuWiki manifest or
 * the editor-tooling files with no error. Both generators now import
 * this array instead.
 *
 * `readonly ComponentContract<Record<string, unknown>>[]` (not a union of
 * each component's own specific `Props`) is deliberate - a homogeneous
 * list that's actually iterable/mappable needs one shared element type, the
 * same widening `resolveDefaults.ts`'s own `CONTRACTS_BY_COMPONENT`
 * already applies per-entry for an identical reason (see that file's own
 * comment). Consumers that need one specific contract's full, precisely-
 * typed shape (`Figure.element.ts`, `resolveDefaults.ts`,
 * `runtimeConfig.schema.ts`) still import that contract directly by name
 * - this registry is for code that genuinely wants to treat every
 * component uniformly (a generator script iterating "all of them"), not
 * a replacement for a direct, precisely-typed import.
 *
 * Order here is the order every generated artifact lists components in
 * (`component-manifest.json`'s `components` object's insertion order,
 * `custom-elements.json`'s `modules` array, `html-custom-data.json`'s
 * `tags` array) - kept stable and meaningful (roughly "oldest/most
 * foundational first") rather than alphabetical, so a diff of a
 * regenerated artifact after adding a new component only ever shows an
 * addition, never a reordering of the existing ones too.
 */
export const componentContracts: readonly ComponentContract<
  Record<string, unknown>
>[] = [
  figureContract as unknown as ComponentContract<Record<string, unknown>>,
  figureGridContract as unknown as ComponentContract<Record<string, unknown>>,
  mathContract as unknown as ComponentContract<Record<string, unknown>>,
  carouselContract as unknown as ComponentContract<Record<string, unknown>>,
  carouselSlideContract as unknown as ComponentContract<
    Record<string, unknown>
  >,
  tabsContract as unknown as ComponentContract<Record<string, unknown>>,
  tabContract as unknown as ComponentContract<Record<string, unknown>>,
  textContract as unknown as ComponentContract<Record<string, unknown>>,
  projectContract as unknown as ComponentContract<Record<string, unknown>>,
  projectHeaderContract as unknown as ComponentContract<
    Record<string, unknown>
  >,
  projectBodyContract as unknown as ComponentContract<Record<string, unknown>>,
  projectReferencesContract as unknown as ComponentContract<
    Record<string, unknown>
  >,
  citeContract as unknown as ComponentContract<Record<string, unknown>>,
  bibliographyContract as unknown as ComponentContract<Record<string, unknown>>,
  referenceContract as unknown as ComponentContract<Record<string, unknown>>,
  xrefContract as unknown as ComponentContract<Record<string, unknown>>,
  cardGridContract as unknown as ComponentContract<Record<string, unknown>>,
  cardContract as unknown as ComponentContract<Record<string, unknown>>,
  cardSectionContract as unknown as ComponentContract<Record<string, unknown>>,
  heroContract as unknown as ComponentContract<Record<string, unknown>>,
  logoGridContract as unknown as ComponentContract<Record<string, unknown>>,
  logoContract as unknown as ComponentContract<Record<string, unknown>>,
  seoContract as unknown as ComponentContract<Record<string, unknown>>,
  sectionContract as unknown as ComponentContract<Record<string, unknown>>,
  tableContract as unknown as ComponentContract<Record<string, unknown>>,
  tableHeadContract as unknown as ComponentContract<Record<string, unknown>>,
  tableBodyContract as unknown as ComponentContract<Record<string, unknown>>,
  tableFootContract as unknown as ComponentContract<Record<string, unknown>>,
  tableRowContract as unknown as ComponentContract<Record<string, unknown>>,
  tableCellContract as unknown as ComponentContract<Record<string, unknown>>,
  projectSectionContract as unknown as ComponentContract<
    Record<string, unknown>
  >,
  sliderContract as unknown as ComponentContract<Record<string, unknown>>,
  slideContract as unknown as ComponentContract<Record<string, unknown>>,
];
