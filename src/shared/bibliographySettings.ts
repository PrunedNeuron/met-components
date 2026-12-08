/**
 * The one shared definition of how a `<met-bibliography>` hands its
 * collection-level settings to its `<met-reference>` children.
 *
 * Settings that change a reference's STRUCTURE (which marker it renders,
 * whether it shows actions, its number) travel as `data-met-bibliography-*`
 * attributes on the bibliography host, which each reference reads and
 * observes. Bibliography.tsx writes them and Reference.tsx reads them
 * through this module only, so the two lists can never drift apart again.
 *
 * Purely visual settings (gap, padding, indent, size, leading) do not go
 * through here at all: they are CSS custom properties set inside the
 * bibliography's shadow root, which inherit through the flat tree into
 * every slotted reference - no JavaScript or observer involved.
 */

import {
  type AuthorConjunction,
  type AuthorStyle,
  type ContentSource,
  resolveAuthorConjunction,
  resolveAuthorStyle,
  resolveContentSource,
} from "./referenceMetadata";

const BIBLIOGRAPHY_VARIANTS = ["plain", "soft", "legacy", "cards"] as const;
export type BibliographyVariant = (typeof BIBLIOGRAPHY_VARIANTS)[number];

const BIBLIOGRAPHY_MARKERS = [
  "auto",
  "none",
  "disc",
  "circle",
  "square",
  "dash",
  "number",
  "bracket",
] as const;
export type BibliographyMarker = (typeof BIBLIOGRAPHY_MARKERS)[number];
export type ResolvedMarker = Exclude<BibliographyMarker, "auto">;

const BIBLIOGRAPHY_ACTIONS = ["auto", "always", "none"] as const;
export type BibliographyActions = (typeof BIBLIOGRAPHY_ACTIONS)[number];
/** What a reference actually does with its actions row. */
export type ResolvedActions = "show" | "none";

const CITATION_STYLES = ["author-year", "numeric", "superscript"] as const;
export type CitationStyleSetting = (typeof CITATION_STYLES)[number];

type BibliographyDensity = "compact" | "comfortable";

/** The attribute-backed settings, as `dataset` keys on the bibliography host. */
export const BIBLIOGRAPHY_DATASET = {
  variant: "metBibliographyVariant",
  numbered: "metBibliographyNumbered",
  marker: "metBibliographyMarker",
  actions: "metBibliographyActions",
  backlinks: "metBibliographyBacklinks",
  density: "metBibliographyDensity",
  previews: "metBibliographyPreviews",
  citationStyle: "metBibliographyCitationStyle",
  contentSource: "metBibliographyContentSource",
  authorStyle: "metBibliographyAuthorStyle",
  authorConjunction: "metBibliographyAuthorConjunction",
} as const;

const toAttribute = (key: string) =>
  `data-${key.replace(/[A-Z]/g, (c) => `-${c.toLowerCase()}`)}`;

/** The same keys as attribute names, for MutationObserver filters. */
export const BIBLIOGRAPHY_DATASET_ATTRIBUTES: readonly string[] =
  Object.values(BIBLIOGRAPHY_DATASET).map(toAttribute);

const isVariant = (value: unknown): value is BibliographyVariant =>
  (BIBLIOGRAPHY_VARIANTS as readonly unknown[]).includes(value);
const isMarker = (value: unknown): value is BibliographyMarker =>
  (BIBLIOGRAPHY_MARKERS as readonly unknown[]).includes(value);
const isCitationStyle = (value: unknown): value is CitationStyleSetting =>
  (CITATION_STYLES as readonly unknown[]).includes(value);

/**
 * The concrete marker for a bibliography. `auto` reproduces every
 * pre-existing look exactly: legacy keeps its disc bullets, plain/soft
 * keep their quiet numbers (or none with `numbered="false"`). New
 * combinations: a numeric citation style numbers its entries the way the
 * citations will read ([1] / 1).
 */
export function resolveMarker(input: {
  marker?: string;
  variant: BibliographyVariant;
  numbered: boolean;
  citationStyle: CitationStyleSetting;
}): ResolvedMarker {
  if (isMarker(input.marker) && input.marker !== "auto") return input.marker;
  if (input.citationStyle === "numeric") return "bracket";
  if (input.citationStyle === "superscript") return "number";
  if (input.variant === "legacy") return "disc";
  return input.numbered ? "number" : "none";
}

/** `auto` keeps the list-like `legacy` variant clean (as before) and shows actions elsewhere. */
export function resolveActions(
  actions: string | undefined,
  variant: BibliographyVariant,
): ResolvedActions {
  if (actions === "none") return "none";
  if (actions === "always") return "show";
  return variant === "legacy" ? "none" : "show";
}

/** `auto` dividers: the ruled plain/soft rows; none for list-like and card layouts. */
export function resolveDividers(
  dividers: string | undefined,
  variant: BibliographyVariant,
): "none" | "solid" | "dashed" {
  if (dividers === "none" || dividers === "solid" || dividers === "dashed") {
    return dividers;
  }
  return variant === "plain" || variant === "soft" ? "solid" : "none";
}

/** What a reference reads back from its bibliography. */
export type ReferenceSettings = {
  variant: BibliographyVariant;
  marker: ResolvedMarker;
  actions: ResolvedActions;
  backlinks: boolean;
  density: BibliographyDensity;
  citationStyle: CitationStyleSetting;
  contentSource: ContentSource;
  authorStyle: AuthorStyle;
  authorConjunction: AuthorConjunction;
  /** Whether this reference is a direct child of a `<met-bibliography>` - only then is it a real list item. */
  inBibliography: boolean;
  number?: number;
};

export const STANDALONE_REFERENCE_SETTINGS: ReferenceSettings = {
  variant: "plain",
  marker: "none",
  actions: "show",
  backlinks: true,
  density: "compact",
  citationStyle: "author-year",
  contentSource: "generated",
  authorStyle: "meteo",
  authorConjunction: "and",
  inBibliography: false,
};

/** A reference's explicit presentation values take precedence over its owner. */
export function resolveReferencePresentation(
  settings: ReferenceSettings,
  explicit: {
    contentSource?: string | null;
    authorStyle?: string | null;
    authorConjunction?: string | null;
  },
): {
  contentSource: ContentSource;
  authorStyle: AuthorStyle;
  authorConjunction: AuthorConjunction;
} {
  return {
    contentSource: resolveContentSource(
      explicit.contentSource ?? settings.contentSource,
    ),
    authorStyle: resolveAuthorStyle(
      explicit.authorStyle ?? settings.authorStyle,
    ),
    authorConjunction: resolveAuthorConjunction(
      explicit.authorConjunction ?? settings.authorConjunction,
    ),
  };
}

/** The direct `<met-reference>` children of a bibliography, in order. */
function bibliographyReferences(bibliography: Element): Element[] {
  return Array.from(bibliography.children).filter(
    (child) => child.localName === "met-reference",
  );
}

/** A reference's 1-based position in its bibliography, if it has one. */
export function referenceNumber(reference: Element): number | undefined {
  const parent = reference.parentElement;
  if (parent?.localName !== "met-bibliography") return undefined;
  const index = bibliographyReferences(parent).indexOf(reference);
  return index >= 0 ? index + 1 : undefined;
}

/** The citation style governing citations of a reference. */
export function referenceCitationStyle(
  reference: Element | undefined,
): CitationStyleSetting {
  const parent = reference?.parentElement;
  if (!(parent instanceof HTMLElement)) return "author-year";
  if (parent.localName !== "met-bibliography") return "author-year";
  const value = parent.dataset[BIBLIOGRAPHY_DATASET.citationStyle];
  return isCitationStyle(value) ? value : "author-year";
}

export function readReferenceSettings(host: HTMLElement): ReferenceSettings {
  const parent = host.parentElement;
  if (parent?.localName !== "met-bibliography") {
    return STANDALONE_REFERENCE_SETTINGS;
  }
  if (!parent) return STANDALONE_REFERENCE_SETTINGS;
  const data = parent.dataset;
  const variant = isVariant(data[BIBLIOGRAPHY_DATASET.variant])
    ? (data[BIBLIOGRAPHY_DATASET.variant] as BibliographyVariant)
    : "plain";
  const citationStyle = isCitationStyle(
    data[BIBLIOGRAPHY_DATASET.citationStyle],
  )
    ? (data[BIBLIOGRAPHY_DATASET.citationStyle] as CitationStyleSetting)
    : "author-year";
  const markerValue = data[BIBLIOGRAPHY_DATASET.marker];
  const marker =
    isMarker(markerValue) && markerValue !== "auto"
      ? markerValue
      : resolveMarker({
          variant,
          numbered: data[BIBLIOGRAPHY_DATASET.numbered] !== "false",
          citationStyle,
        });
  const actionsValue = data[BIBLIOGRAPHY_DATASET.actions];
  return {
    variant,
    marker,
    actions:
      actionsValue === "show" || actionsValue === "none"
        ? actionsValue
        : resolveActions(actionsValue, variant),
    backlinks: data[BIBLIOGRAPHY_DATASET.backlinks] !== "false",
    density:
      data[BIBLIOGRAPHY_DATASET.density] === "comfortable"
        ? "comfortable"
        : "compact",
    citationStyle,
    contentSource: resolveContentSource(
      data[BIBLIOGRAPHY_DATASET.contentSource],
    ),
    authorStyle: resolveAuthorStyle(data[BIBLIOGRAPHY_DATASET.authorStyle]),
    authorConjunction: resolveAuthorConjunction(
      data[BIBLIOGRAPHY_DATASET.authorConjunction],
    ),
    inBibliography: true,
    number: referenceNumber(host) ?? 1,
  };
}

export function sameReferenceSettings(
  a: ReferenceSettings,
  b: ReferenceSettings,
): boolean {
  const keys = new Set([...Object.keys(a), ...Object.keys(b)]) as Set<
    keyof ReferenceSettings
  >;
  return [...keys].every((key) => a[key] === b[key]);
}
