import {
  COMPONENT_NAMES,
  type ComponentInfo,
  componentInfo,
  type PropInfo,
} from "../model/contractIndex";
import { GUIDE_EXAMPLES } from "./guides.docs";
import {
  cardDocs,
  cardGridDocs,
  cardSectionDocs,
  heroDocs,
  logoDocs,
  logoGridDocs,
  projectBodyDocs,
  projectDocs,
  projectHeaderDocs,
  projectReferencesDocs,
  projectSectionDocs,
  sectionDocs,
  seoDocs,
  tabDocs,
  tabsDocs,
  textDocs,
} from "./layout.docs";
import {
  carouselDocs,
  carouselSlideDocs,
  figureDocs,
  figureGridDocs,
  slideDocs,
  sliderDocs,
} from "./media.docs";
import {
  bibliographyDocs,
  citeDocs,
  mathDocs,
  referenceDocs,
  xrefDocs,
} from "./scientific.docs";
import {
  tableBodyDocs,
  tableCellDocs,
  tableDocs,
  tableFootDocs,
  tableHeadDocs,
  tableRowDocs,
} from "./table.docs";
import {
  type ComponentDocDescriptor,
  type ControlSpec,
  type DocExample,
  inferControl,
  inferGroup,
  PROP_GROUP_ORDER,
  type PropGroup,
} from "./types";

/**
 * Every component's documentation descriptor, keyed by contract name - the
 * docs-side companion of src/contracts/registry.ts. The coverage test
 * requires exactly one entry per registered contract.
 */
export const DESCRIPTORS: Record<string, ComponentDocDescriptor> =
  Object.fromEntries(
    [
      figureDocs,
      figureGridDocs,
      mathDocs,
      carouselDocs,
      carouselSlideDocs,
      sliderDocs,
      slideDocs,
      tabsDocs,
      tabDocs,
      textDocs,
      projectDocs,
      projectHeaderDocs,
      projectSectionDocs,
      projectBodyDocs,
      projectReferencesDocs,
      citeDocs,
      bibliographyDocs,
      referenceDocs,
      xrefDocs,
      cardGridDocs,
      cardDocs,
      cardSectionDocs,
      heroDocs,
      logoGridDocs,
      logoDocs,
      sectionDocs,
      seoDocs,
      tableDocs,
      tableHeadDocs,
      tableBodyDocs,
      tableFootDocs,
      tableRowDocs,
      tableCellDocs,
    ].map((d) => [d.name, d]),
  );

export { GUIDE_EXAMPLES };

export function descriptor(name: string): ComponentDocDescriptor {
  const d = DESCRIPTORS[name];
  if (!d) throw new Error(`No documentation descriptor for "${name}"`);
  return d;
}

export type ResolvedProp = PropInfo & {
  group: PropGroup;
  control: ControlSpec;
  limitation?: string;
};

/** A component's props with their resolved group and editor, in builder order. */
export function resolvedProps(name: string): ResolvedProp[] {
  const info = componentInfo(name) as ComponentInfo;
  const d = descriptor(name);
  const props = info.props.map((p): ResolvedProp => {
    const limitation = d.limitations?.[p.prop];
    return {
      ...p,
      group: d.groups?.[p.prop] ?? inferGroup(p.prop, p.entry),
      control: d.controls?.[p.prop] ?? inferControl(p),
      ...(limitation ? { limitation } : {}),
    };
  });
  return props.sort(
    (a, b) =>
      PROP_GROUP_ORDER.indexOf(a.group) - PROP_GROUP_ORDER.indexOf(b.group),
  );
}

/** Every example of a component - presets, quick start and curated examples - keyed `name/id`. */
export function examplesOf(name: string): Map<string, DocExample> {
  const d = descriptor(name);
  const out = new Map<string, DocExample>();
  for (const ex of [...d.presets, d.quickStart, ...d.examples]) {
    out.set(`${name}/${ex.id}`, ex);
  }
  return out;
}

/** Global example lookup: `"figure/lightbox-zoom"` or a guide example `"recipes/<id>"`. */
export function exampleById(id: string): DocExample {
  const [scope, rest] = id.split("/");
  const guide = GUIDE_EXAMPLES[scope ?? ""]?.find((e) => e.id === rest);
  if (guide) return guide;
  const ex = DESCRIPTORS[scope ?? ""]
    ? examplesOf(scope ?? "").get(id)
    : undefined;
  if (!ex) throw new Error(`Unknown documentation example "${id}"`);
  return ex;
}

/** Every documentation example, for fixtures, snippet checks and coverage. */
export function allExamples(): { id: string; example: DocExample }[] {
  const out: { id: string; example: DocExample }[] = [];
  const seen = new Set<string>();
  for (const name of COMPONENT_NAMES) {
    for (const [id, example] of examplesOf(name)) {
      if (seen.has(example.markup)) continue;
      seen.add(example.markup);
      out.push({ id, example });
    }
  }
  for (const [scope, examples] of Object.entries(GUIDE_EXAMPLES)) {
    for (const example of examples) {
      if (seen.has(example.markup)) continue;
      seen.add(example.markup);
      out.push({ id: `${scope}/${example.id}`, example });
    }
  }
  return out;
}
