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

import profilesJson from "./bibliographyProfiles.json";
import { type ExtractMode, resolveExtractMode } from "./extractMode";
import {
  type AuthorConjunction,
  type AuthorStyle,
  type ContainerStyle,
  type ContentSource,
  type DoiStyle,
  type LinkTarget,
  resolveAuthorConjunction,
  resolveAuthorStyle,
  resolveContainerStyle,
  resolveContentSource,
  resolveDoiStyle,
  resolveLinkTarget,
  resolveTitleStyle,
  type TitleStyle,
} from "./referenceMetadata";
import { getRuntimeConfigOverride } from "./runtimeConfigState";

/** The presentation settings a formatting profile bundles. */
export type ProfiledSetting =
  | "authorStyle"
  | "authorConjunction"
  | "containerStyle"
  | "titleStyle"
  | "doiStyle";
const FORMAT_PROFILES = Object.fromEntries(
  Object.entries(profilesJson.formats).filter(
    (entry): entry is [string, Record<ProfiledSetting, string>] =>
      !entry[0].startsWith("$") && typeof entry[1] === "object",
  ),
);
/** Former profile names: `apa` is `surname-ampersand` (author-list
 * conventions only, not full APA style). */
const FORMAT_ALIASES: Record<string, string> = Object.fromEntries(
  Object.entries(profilesJson.formats.$aliases).filter(
    (entry): entry is [string, string] =>
      !entry[0].startsWith("$") && typeof entry[1] === "string",
  ),
);
/** A known profile's name (an alias resolved), else undefined. */
export const resolveFormatProfile = (value: unknown): string | undefined => {
  if (typeof value !== "string") return undefined;
  const name = Object.hasOwn(FORMAT_ALIASES, value)
    ? FORMAT_ALIASES[value]
    : value;
  return name && !name.startsWith("$") && Object.hasOwn(FORMAT_PROFILES, name)
    ? name
    : undefined;
};
/** What a profile sets a setting to (undefined: no such profile). */
export const profileSetting = (
  profile: unknown,
  key: ProfiledSetting,
): string | undefined => {
  const name = resolveFormatProfile(profile);
  return name ? FORMAT_PROFILES[name]?.[key] : undefined;
};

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

const EXPORT_FORMATS = ["bibtex", "ris", "csl"] as const;
export type ExportFormatSetting = (typeof EXPORT_FORMATS)[number];

/** `exports="bibtex ris csl"`: the known formats, in the order given;
 * anything unknown is ignored, and nothing at all means BibTeX. */
export function resolveExports(
  value: string | undefined | null,
): readonly ExportFormatSetting[] {
  if (value === "none") return [];
  const formats = (value ?? "")
    .split(/[\s,]+/)
    .filter((format): format is ExportFormatSetting =>
      (EXPORT_FORMATS as readonly string[]).includes(format),
    );
  return formats.length ? [...new Set(formats)] : ["bibtex"];
}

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
  containerStyle: "metBibliographyContainerStyle",
  titleStyle: "metBibliographyTitleStyle",
  doiStyle: "metBibliographyDoiStyle",
  linkTarget: "metBibliographyLinkTarget",
  extract: "metBibliographyExtract",
  typeHint: "metBibliographyTypeHint",
  exports: "metBibliographyExports",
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
  containerStyle: ContainerStyle;
  titleStyle: TitleStyle;
  doiStyle: DoiStyle;
  /** Where rendered links open (`new-tab` by default). */
  linkTarget: LinkTarget;
  /** Metadata extraction from the authored body; `auto` unless configured. */
  extract: ExtractMode;
  /** The bibliography's `type-hint` as written (`""`: none). */
  typeHint: string;
  /** The record formats the actions offer to copy (`bibtex` by default). */
  exports: readonly ExportFormatSetting[];
  /** Whether this reference is a direct child of a `<met-bibliography>` - only then is it a real list item. */
  inBibliography: boolean;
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
  containerStyle: "italic",
  titleStyle: "plain",
  doiStyle: "url",
  linkTarget: "new-tab",
  extract: "auto",
  typeHint: "",
  exports: ["bibtex"],
  inBibliography: false,
};

/** The first value a resolver accepts as it is (an invalid value at one
 * level falls through to the next, as on the server). */
export function firstValid<T>(
  resolve: (value: unknown) => T,
  ...values: unknown[]
): T | undefined {
  for (const value of values)
    if (value !== undefined && value !== null && resolve(value) === value)
      return value as T;
  return undefined;
}

/**
 * Settings of a reference outside any bibliography: the site's runtime
 * defaults for `components.bibliography` (the same level the server reads
 * from conf/metcomponents.json), else the built-in ones.
 */
function standaloneReferenceSettings(): ReferenceSettings {
  const site = getRuntimeConfigOverride()?.components?.bibliography as
    | Record<string, unknown>
    | undefined;
  if (!site) return STANDALONE_REFERENCE_SETTINGS;
  const base = STANDALONE_REFERENCE_SETTINGS;
  // Each setting: the site's own value, else its profile's, else built-in.
  const pick = <T>(resolve: (value: unknown) => T, key: ProfiledSetting) =>
    firstValid(resolve, site[key], profileSetting(site.profile, key));
  return {
    ...base,
    contentSource:
      firstValid(resolveContentSource, site.contentSource) ??
      base.contentSource,
    authorStyle: pick(resolveAuthorStyle, "authorStyle") ?? base.authorStyle,
    authorConjunction:
      pick(resolveAuthorConjunction, "authorConjunction") ??
      base.authorConjunction,
    containerStyle:
      pick(resolveContainerStyle, "containerStyle") ?? base.containerStyle,
    titleStyle: pick(resolveTitleStyle, "titleStyle") ?? base.titleStyle,
    doiStyle: pick(resolveDoiStyle, "doiStyle") ?? base.doiStyle,
    linkTarget:
      firstValid(resolveLinkTarget, site.linkTarget) ?? base.linkTarget,
    extract: resolveExtractMode(site.extract) ?? base.extract,
  };
}

/** Each presentation setting a reference may give itself, and the
 * attribute that gives it: the one list every consumer reads. */
const REFERENCE_PRESENTATION_ATTRIBUTES = {
  contentSource: "content-source",
  authorStyle: "author-style",
  authorConjunction: "author-conjunction",
  containerStyle: "container-style",
  titleStyle: "title-style",
  doiStyle: "doi-style",
  linkTarget: "link-target",
  profile: "profile",
} as const;

type ExplicitPresentation = {
  -readonly [K in keyof typeof REFERENCE_PRESENTATION_ATTRIBUTES]?:
    | string
    | null;
};

/**
 * A reference element's effective presentation: its own attributes and
 * profile over its bibliography's (or the site's) settings - exactly what
 * the entry renders, for every other consumer (citation previews, ...).
 */
export function referencePresentationFor(element: HTMLElement) {
  const explicit: ExplicitPresentation = {};
  for (const [key, attribute] of Object.entries(
    REFERENCE_PRESENTATION_ATTRIBUTES,
  ) as [keyof ExplicitPresentation, string][])
    explicit[key] = element.getAttribute(attribute);
  return resolveReferencePresentation(readReferenceSettings(element), explicit);
}

/** The presentation of a reference with no element (site defaults). */
export const defaultReferencePresentation = () =>
  resolveReferencePresentation(standaloneReferenceSettings(), {});

/**
 * The presentation of a reference carrying `reference` attributes in a
 * bibliography carrying `bibliography` attributes (`profile`,
 * `author-style`, ...), over the site defaults: each level's own values
 * first, then its profile (the docs' Reference lab).
 */
export function presentationFromAttributes(
  bibliography: Readonly<Record<string, string | undefined>>,
  reference: Readonly<Record<string, string | undefined>> = {},
) {
  const explicit = (
    attributes: Readonly<Record<string, string | undefined>>,
  ) => {
    const out: ExplicitPresentation = {};
    for (const [key, attribute] of Object.entries(
      REFERENCE_PRESENTATION_ATTRIBUTES,
    ) as [keyof ExplicitPresentation, string][])
      out[key] = attributes[attribute] || null;
    return out;
  };
  const site = standaloneReferenceSettings();
  const owner: ReferenceSettings = {
    ...site,
    ...resolveReferencePresentation(site, explicit(bibliography)),
  };
  return resolveReferencePresentation(owner, explicit(reference));
}

/** A reference's explicit presentation values take precedence over its owner. */
export function resolveReferencePresentation(
  settings: ReferenceSettings,
  explicit: ExplicitPresentation,
): {
  contentSource: ContentSource;
  authorStyle: AuthorStyle;
  authorConjunction: AuthorConjunction;
  containerStyle: ContainerStyle;
  titleStyle: TitleStyle;
  doiStyle: DoiStyle;
  linkTarget: LinkTarget;
} {
  return {
    doiStyle:
      firstValid(
        resolveDoiStyle,
        explicit.doiStyle,
        profileSetting(explicit.profile, "doiStyle"),
      ) ?? settings.doiStyle,
    linkTarget:
      firstValid(resolveLinkTarget, explicit.linkTarget) ?? settings.linkTarget,
    containerStyle:
      firstValid(
        resolveContainerStyle,
        explicit.containerStyle,
        profileSetting(explicit.profile, "containerStyle"),
      ) ?? settings.containerStyle,
    titleStyle:
      firstValid(
        resolveTitleStyle,
        explicit.titleStyle,
        profileSetting(explicit.profile, "titleStyle"),
      ) ?? settings.titleStyle,
    contentSource:
      firstValid(resolveContentSource, explicit.contentSource) ??
      settings.contentSource,
    authorStyle:
      firstValid(
        resolveAuthorStyle,
        explicit.authorStyle,
        profileSetting(explicit.profile, "authorStyle"),
      ) ?? settings.authorStyle,
    authorConjunction:
      firstValid(
        resolveAuthorConjunction,
        explicit.authorConjunction,
        profileSetting(explicit.profile, "authorConjunction"),
      ) ?? settings.authorConjunction,
  };
}

/**
 * The bibliography that owns a reference: its nearest `<met-bibliography>`
 * ancestor. A nested bibliography owns only its own references, so
 * numbering, sorting and citation style never leak between the two.
 */
export function owningBibliography(
  reference: Element | undefined,
): HTMLElement | undefined {
  const owner = reference?.parentElement?.closest("met-bibliography");
  return owner instanceof HTMLElement ? owner : undefined;
}

/** A bibliography's own references, in document order. */
function bibliographyReferences(bibliography: Element): Element[] {
  return Array.from(bibliography.querySelectorAll("met-reference")).filter(
    (reference) => owningBibliography(reference) === bibliography,
  );
}

/** A reference's 1-based position among its bibliography's own references. */
export function referenceNumber(reference: Element): number | undefined {
  const owner = owningBibliography(reference);
  if (!owner) return undefined;
  const index = bibliographyReferences(owner).indexOf(reference);
  return index >= 0 ? index + 1 : undefined;
}

/** The citation style a bibliography sets for citations of its references. */
export function bibliographyCitationStyle(
  bibliography: Element | undefined,
): CitationStyleSetting {
  if (!(bibliography instanceof HTMLElement)) return "author-year";
  const value = bibliography.dataset[BIBLIOGRAPHY_DATASET.citationStyle];
  return isCitationStyle(value) ? value : "author-year";
}

export function readReferenceSettings(host: HTMLElement): ReferenceSettings {
  const parent = owningBibliography(host);
  if (!parent) return standaloneReferenceSettings();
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
    // A missing or invalid value falls back like the bibliography's own
    // unset default: comfortable for legacy, compact otherwise.
    density:
      data[BIBLIOGRAPHY_DATASET.density] === "compact" ||
      data[BIBLIOGRAPHY_DATASET.density] === "comfortable"
        ? (data[BIBLIOGRAPHY_DATASET.density] as BibliographyDensity)
        : variant === "legacy"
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
    containerStyle: resolveContainerStyle(
      data[BIBLIOGRAPHY_DATASET.containerStyle],
    ),
    titleStyle: resolveTitleStyle(data[BIBLIOGRAPHY_DATASET.titleStyle]),
    doiStyle: resolveDoiStyle(data[BIBLIOGRAPHY_DATASET.doiStyle]),
    linkTarget: resolveLinkTarget(data[BIBLIOGRAPHY_DATASET.linkTarget]),
    extract: resolveExtractMode(data[BIBLIOGRAPHY_DATASET.extract]) ?? "auto",
    typeHint: data[BIBLIOGRAPHY_DATASET.typeHint] ?? "",
    exports: resolveExports(data[BIBLIOGRAPHY_DATASET.exports]),
    inBibliography: host.parentElement === parent,
  };
}

export function sameReferenceSettings(
  a: ReferenceSettings,
  b: ReferenceSettings,
): boolean {
  const keys = new Set([...Object.keys(a), ...Object.keys(b)]) as Set<
    keyof ReferenceSettings
  >;
  return [...keys].every((key) =>
    key === "exports"
      ? a.exports.join(" ") === b.exports.join(" ")
      : a[key] === b[key],
  );
}
