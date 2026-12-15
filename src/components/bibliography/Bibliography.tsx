import { type CSSProperties, useId, useLayoutEffect, useState } from "react";
import type { SchemaProps } from "../../contracts/structuredData.shared";
import {
  BIBLIOGRAPHY_DATASET,
  type BibliographyActions,
  type BibliographyMarker,
  type BibliographyVariant,
  type CitationStyleSetting,
  firstValid,
  type ProfiledSetting,
  profileSetting,
  resolveActions,
  resolveDividers,
  resolveExports,
  resolveMarker,
} from "../../shared/bibliographySettings";
import { resolveSpacing } from "../../shared/cssLength";
import { type ExtractMode, resolveExtractMode } from "../../shared/extractMode";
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
} from "../../shared/referenceMetadata";
import { resolveTypeHint } from "../../shared/referenceResolve";

export type BibliographyProps = SchemaProps & {
  /** Stable native HTML id for linking to the bibliography as a whole. */
  id?: string;
  /**
   * Accessible name of the section; also its visible heading when
   * `headingLevel` is set. Optional: by default the name is the page
   * heading directly above the bibliography, or "References".
   */
  label?: string;
  /**
   * `plain` - a minimal list with hairline rules; `soft` - the same in one
   * subtle panel; `legacy` - an ordinary DokuWiki bullet list; `cards` -
   * each entry on its own flat card.
   */
  variant?: BibliographyVariant;
  /** How citations of these references read: author-year, [1], or superscript numbers. */
  citationStyle?: CitationStyleSetting;
  /** Default source for each reference's displayed entry. */
  contentSource?: ContentSource;
  /** Default formatting for metadata-generated author lists. */
  authorStyle?: AuthorStyle;
  /** The word before the last generated author: `and` (default), `ampersand` or `none`. */
  authorConjunction?: AuthorConjunction;
  /** Marker beside each entry; `auto` follows the variant and citation style. */
  marker?: BibliographyMarker;
  /** Quiet ordinal numbers for `marker="auto"` (plain, soft, cards). */
  numbered?: boolean;
  /** DOI/copy/BibTeX/backlink actions: auto, always, or none. */
  actions?: BibliographyActions;
  /** Shows citation count/backlink actions when citations exist. */
  backlinks?: boolean;
  /** Coarse spacing preset; `gap`/`padding` set exact values. When unset,
   * `legacy` is comfortable and every other variant compact. */
  density?: "compact" | "comfortable";
  /** Entry text size: `auto`, a preset (xs/sm/md/lg), a multiple (`"0.9"`) or a CSS size. */
  size?: string;
  /** Entry line height: tight/normal/relaxed, a ratio (`"1.45"`) or a length. */
  leading?: string;
  /** Space between entries: none/xs/sm/md/lg/xl, px number, or a CSS length. */
  gap?: string;
  /** Inner padding of each entry: none/xs/sm/md/lg, px number, or a CSS length. */
  padding?: string;
  /** Padding of the section itself: none/sm/md/lg, px number, or a CSS length. */
  inset?: string;
  /** List indent of the legacy variant. */
  indent?: string;
  /** Corner radius of the soft panel and of cards: auto (the site's `--radius-lg`), none/sm/md/lg/xl, or a CSS length. */
  radius?: string;
  /** Rules between entries. */
  dividers?: "auto" | "none" | "solid" | "dashed";
  /** Two columns on wide containers. */
  columns?: "1" | "2";
  /**
   * Renders `label` (default "References") as a visible heading at this
   * level, or not at all
   * (`"none"`, the default) - the common case on a real wiki page, which
   * already provides its own heading (e.g. `=== References ===`) directly
   * above the component. `label` still names the section accessibly
   * either way.
   */
  headingLevel?: "none" | "2" | "3" | "4" | "5" | "6";
  /**
   * Enables the read-only scholarly hover/focus preview popover for every
   * `<met-cite>`/`<met-xref>` in this bibliography's own content scope.
   * Click navigation, smooth scrolling, and target highlighting are
   * unaffected either way - only the popover itself is toggled.
   */
  previews?: boolean;
  /** Journal/container emphasis in generated entries. */
  containerStyle?: ContainerStyle;
  /** Title emphasis in generated entries. */
  titleStyle?: TitleStyle;
  /** How a DOI is written in generated entries (`url` by default). */
  doiStyle?: DoiStyle;
  /** A named bundle of the formatting settings (`meteo`, `apa`, `compact`); a setting given here wins over it. */
  profile?: string;
  /** Where the links of generated and enhanced entries open: `new-tab` (default) or `same-tab`. */
  linkTarget?: LinkTarget;
  /** Metadata extraction from authored entries (`auto` by default). */
  extract?: ExtractMode;
  /** The kind of works the list holds, used when an entry shows none. */
  typeHint?: string;
  /**
   * DokuWiki only: `auto` (default) turns each item of a plain list
   * written directly inside the bibliography into a reference; `off`
   * leaves the list as authored.
   */
  ingest?: "auto" | "off";
  /** Copyable record formats: "bibtex", "ris", "csl" or "none". */
  exports?: string;
};

/** Preset scales. Kept in em so every value follows the reference text size. */
const SIZE_PRESETS = {
  auto: "var(--met-bibliography-size-auto, 0.92em)",
  xs: "0.8em",
  sm: "0.92em",
  md: "1em",
  lg: "1.08em",
};
const LEADING_PRESETS = { tight: "1.4", normal: "1.55", relaxed: "1.7" };
const GAP_PRESETS = {
  none: "0px",
  xs: "0.25em",
  sm: "0.5em",
  md: "0.75em",
  lg: "1em",
  xl: "1.5em",
};
const PADDING_PRESETS = {
  none: "0px",
  xs: "0.25em",
  sm: "0.5em",
  md: "0.9em",
  lg: "1.25em",
};
const INSET_PRESETS = {
  none: "0px",
  sm: "0.5em",
  md: "0.75em",
  lg: "1.25em",
};
const INDENT_PRESETS = { none: "0px", sm: "1em", md: "1.5em", lg: "2.5em" };
/** The site's own radius scale (SPP2115 tokens.css), else met-components'. */
const RADIUS_PRESETS = {
  none: "0px",
  sm: "var(--radius-sm, var(--met-radius-sm))",
  md: "var(--radius-md, var(--met-radius-md))",
  lg: "var(--radius-lg, var(--met-radius-lg))",
  xl: "var(--radius-xl, 16px)",
};

/**
 * Writes the authored spacing values as custom properties on the shadow
 * section. Only valid values are written, so an absent or malformed prop
 * leaves the variant's own default (or a page-level custom property on
 * the host) in charge.
 */
function spacingStyle(props: BibliographyProps): CSSProperties {
  const entries: Array<[string, string | null]> = [
    [
      "--met-bibliography-size",
      resolveSpacing(props.size, SIZE_PRESETS, "font-size"),
    ],
    [
      "--met-bibliography-leading",
      resolveSpacing(props.leading, LEADING_PRESETS, "line-height"),
    ],
    ["--met-bibliography-gap", resolveSpacing(props.gap, GAP_PRESETS)],
    [
      "--met-bibliography-padding",
      resolveSpacing(props.padding, PADDING_PRESETS),
    ],
    ["--met-bibliography-inset", resolveSpacing(props.inset, INSET_PRESETS)],
    [
      "--met-bibliography-indent",
      props.indent === "auto"
        ? null
        : resolveSpacing(props.indent, INDENT_PRESETS),
    ],
    [
      "--met-bibliography-radius",
      props.radius === "auto"
        ? null
        : resolveSpacing(props.radius, RADIUS_PRESETS),
    ],
  ];
  const style: Record<string, string> = {};
  for (const [name, value] of entries) {
    if (value !== null) style[name] = value;
  }
  return style as CSSProperties;
}

const HEADING = /^h[1-6]$/;

/**
 * The text of the heading that introduces `element` on the page: its
 * previous sibling, or - when it opens its container (DokuWiki's
 * `<div class="levelN">` section wrapper, a `<met project-references>`) -
 * the container's previous sibling, a few levels up at most. Only an
 * immediately preceding heading counts: anything else in between means
 * the heading is not this bibliography's.
 */
function precedingHeadingText(element: Element): string | undefined {
  let current: Element | null = element;
  for (let depth = 0; current && depth < 4; depth += 1) {
    const previous: Element | null = current.previousElementSibling;
    if (previous) {
      if (!HEADING.test(previous.localName)) return undefined;
      return previous.textContent?.replace(/\s+/g, " ").trim() || undefined;
    }
    current = current.parentElement;
  }
  return undefined;
}

const VARIANTS = new Set<BibliographyVariant>([
  "plain",
  "soft",
  "legacy",
  "cards",
]);

/** Children that are never content (scripts, templates, styles). */
const NON_CONTENT_CHILDREN = new Set(["script", "template", "style"]);

export function Bibliography(
  props: BibliographyProps & {
    container?: ShadowRoot;
    // Injected by defineMetElement.ts: the site's bibliography defaults.
    // The formatting settings are contextDependent (a list's own profile
    // outranks the site's value), so they are resolved here instead.
    runtimeDefaults?: Record<string, unknown>;
  },
) {
  const {
    label,
    variant: rawVariant = "plain",
    citationStyle = "author-year",
    contentSource: rawContentSource = "generated",
    marker = "auto",
    numbered = true,
    actions = "auto",
    backlinks = true,
    density: densityProp,
    dividers = "auto",
    columns = "1",
    headingLevel = "none",
    previews = true,
    profile,
    runtimeDefaults,
    linkTarget = "new-tab",
    extract = "auto",
    typeHint,
    exports = "bibtex",
    container,
  } = props;
  const variant: BibliographyVariant = VARIANTS.has(rawVariant)
    ? rawVariant
    : "plain";
  const contentSource = resolveContentSource(rawContentSource);
  // Each formatting setting: this list's own value, else its profile's,
  // else the site's value, else the site's profile's, else built-in.
  const site = (runtimeDefaults ?? {}) as Record<string, unknown>;
  const cascade = <T,>(resolve: (value: unknown) => T, key: ProfiledSetting) =>
    firstValid(
      resolve,
      props[key],
      profileSetting(profile, key),
      site[key],
      profileSetting(site.profile, key),
    ) ?? resolve(undefined);
  const authorStyle = cascade(resolveAuthorStyle, "authorStyle");
  const authorConjunction = cascade(
    resolveAuthorConjunction,
    "authorConjunction",
  );
  const containerStyle = cascade(resolveContainerStyle, "containerStyle");
  const titleStyle = cascade(resolveTitleStyle, "titleStyle");
  const doiStyle = cascade(resolveDoiStyle, "doiStyle");
  const headingId = `met-bibliography-${useId().replaceAll(":", "")}`;
  const host = container?.host;
  // Unset density is per variant: the list-like legacy layout gets the
  // comfortable rhythm, every other variant stays compact.
  const density: "compact" | "comfortable" =
    densityProp === "compact" || densityProp === "comfortable"
      ? densityProp
      : variant === "legacy"
        ? "comfortable"
        : "compact";
  // variant controls presentation; heading-level controls the visible
  // heading. A real wiki page provides its own heading (=== References
  // ===) directly above the component, so heading-level="none" (the
  // default) renders no internal visible heading for any variant. label
  // still names the section accessibly either way.
  // Without a `label`, the section is named by the page heading right
  // above it (a wiki page's own `== References ==`), read once at mount -
  // copied as text, since an IDREF cannot point out of a shadow root.
  const [pageHeading, setPageHeading] = useState<string | undefined>();
  useLayoutEffect(() => {
    if (label || !(host instanceof HTMLElement)) return;
    setPageHeading(precedingHeadingText(host));
  }, [host, label]);
  const accessibleName = label || pageHeading || "References";
  const showHeading = headingLevel !== "none";
  const HeadingTag = showHeading
    ? (`h${headingLevel}` as "h2" | "h3" | "h4" | "h5" | "h6")
    : undefined;
  const labelledById = showHeading ? headingId : undefined;
  const resolvedMarker = resolveMarker({
    marker,
    variant,
    numbered,
    citationStyle,
  });
  const resolvedActions = resolveActions(actions, variant);

  // Each child reference observes these attributes, so only values that
  // actually changed are written (writing an identical value still queues
  // a mutation record for every reference), and they are removed only when
  // this component goes away - not between two renders.
  useLayoutEffect(() => {
    if (!(host instanceof HTMLElement)) return;
    const next: Record<string, string> = {
      [BIBLIOGRAPHY_DATASET.variant]: variant,
      [BIBLIOGRAPHY_DATASET.numbered]: String(numbered),
      [BIBLIOGRAPHY_DATASET.marker]: resolvedMarker,
      [BIBLIOGRAPHY_DATASET.actions]: resolvedActions,
      [BIBLIOGRAPHY_DATASET.backlinks]: String(backlinks),
      [BIBLIOGRAPHY_DATASET.density]: density,
      [BIBLIOGRAPHY_DATASET.previews]: String(previews),
      [BIBLIOGRAPHY_DATASET.citationStyle]: citationStyle,
      [BIBLIOGRAPHY_DATASET.contentSource]: contentSource,
      [BIBLIOGRAPHY_DATASET.authorStyle]: authorStyle,
      [BIBLIOGRAPHY_DATASET.authorConjunction]: authorConjunction,
      [BIBLIOGRAPHY_DATASET.containerStyle]:
        resolveContainerStyle(containerStyle),
      [BIBLIOGRAPHY_DATASET.titleStyle]: resolveTitleStyle(titleStyle),
      [BIBLIOGRAPHY_DATASET.doiStyle]: resolveDoiStyle(doiStyle),
      [BIBLIOGRAPHY_DATASET.linkTarget]: resolveLinkTarget(linkTarget),
      [BIBLIOGRAPHY_DATASET.extract]: resolveExtractMode(extract) ?? "auto",
      [BIBLIOGRAPHY_DATASET.exports]:
        resolveExports(exports).join(" ") || "none",
      [BIBLIOGRAPHY_DATASET.typeHint]: resolveTypeHint(typeHint) ?? "",
    };
    for (const [key, value] of Object.entries(next)) {
      if (host.dataset[key] !== value) host.dataset[key] = value;
    }
  }, [
    host,
    variant,
    numbered,
    resolvedMarker,
    resolvedActions,
    backlinks,
    density,
    previews,
    citationStyle,
    contentSource,
    authorStyle,
    authorConjunction,
    containerStyle,
    titleStyle,
    doiStyle,
    linkTarget,
    extract,
    exports,
    typeHint,
  ]);
  useLayoutEffect(() => {
    if (!(host instanceof HTMLElement)) return;
    return () => {
      for (const key of Object.values(BIBLIOGRAPHY_DATASET)) {
        delete host.dataset[key];
      }
    };
  }, [host]);

  // Content kept as the author wrote it (a list that is not read as
  // references) is not a list item: a bibliography holding any is not
  // presented as a list, so neither its own <ol>/<ul> nor its references'
  // list-item role claims a structure the content does not have.
  const [kept, setKept] = useState(false);
  useLayoutEffect(() => {
    if (!(host instanceof HTMLElement)) return;
    const update = () => {
      const children = Array.from(host.children);
      const next = children.some(
        (child) =>
          child.localName !== "met-reference" &&
          !NON_CONTENT_CHILDREN.has(child.localName),
      );
      for (const child of children)
        if (child.localName === "met-reference") {
          if (next) child.removeAttribute("role");
          else if (child.getAttribute("role") !== "listitem")
            child.setAttribute("role", "listitem");
        }
      setKept(next);
    };
    update();
    const observer = new MutationObserver(update);
    observer.observe(host, { childList: true });
    return () => observer.disconnect();
  }, [host]);

  return (
    <section
      className="met-bibliography"
      part="section"
      data-variant={variant}
      data-density={density}
      data-marker={resolvedMarker}
      data-dividers={resolveDividers(dividers, variant)}
      data-columns={columns === "2" ? "2" : "1"}
      style={spacingStyle(props)}
      role="doc-bibliography"
      aria-label={labelledById ? undefined : accessibleName}
      aria-labelledby={labelledById}
    >
      {showHeading && HeadingTag ? (
        <HeadingTag
          id={headingId}
          className="met-bibliography__heading"
          part="heading"
        >
          {label || "References"}
        </HeadingTag>
      ) : null}
      {/* An ordered list whenever the entries are numbered, so assistive
          technology announces the same numbering sighted readers see. */}
      {kept ? (
        <div className="met-bibliography__list" part="list">
          <slot />
        </div>
      ) : resolvedMarker === "number" || resolvedMarker === "bracket" ? (
        <ol className="met-bibliography__list" part="list">
          <slot />
        </ol>
      ) : (
        <ul className="met-bibliography__list" part="list">
          <slot />
        </ul>
      )}
    </section>
  );
}
