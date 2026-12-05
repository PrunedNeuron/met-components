import generatedConfig from "../shared/generated-config.json";
import type {
  BibliographyDefaults,
  BuildConfig,
  CardDefaults,
  CardGridDefaults,
  CardSectionDefaults,
  CarouselDefaults,
  CiteDefaults,
  ComponentDefaultsConfig,
  ConfigShape,
  FigureDefaults,
  FigureGridDefaults,
  MathDefaults,
  MathFont,
  RuntimeLightboxCaptionConfig,
  RuntimeTheme,
  TabsDefaults,
  XrefDefaults,
} from "./config.types";

/**
 * The single code-owned source for every built-in default this library
 * ships with - "delete all runtime config and the library still works
 * with sane defaults" (design.md's config-foundation invariant) is meant
 * to become literally true once components read from this file instead of
 * their own inline destructuring defaults (that wiring is Phase 4/9, not
 * this one - see this module's own header note below).
 *
 * Two kinds of value live here, and each is sourced differently on
 * purpose:
 *
 * 1. A contract's own literal `default` (e.g. `figureContract.props.fit.default
 *    === "responsive"`) - these are simply copied from the contract
 *    (`figure.contract.ts`/`figure-grid.contract.ts`/`math.contract.ts`),
 *    which is already the single source of truth for them. There is
 *    nothing to invent.
 * 2. A `configurableDefault: true` prop whose contract entry deliberately
 *    has NO literal `default` - per `componentContract.ts`'s own
 *    `PropContractEntry.default` comment, this means the prop's real
 *    default is either a design token (radius/accentColor/background/
 *    hoverDuration below - resolved through `shared/figure-base.css`'s
 *    `:host` block, which itself defaults to `generated-tokens.css`'s
 *    build-time tokens) or FigureGrid's own CSS-only defaults
 *    (columns, `FigureGrid.css`), or is genuinely absent
 *    (captionAlign/variant/hoverEffect - "unset" IS the real default,
 *    documented at each one below).
 *
 * `builtInTheme` below reads `generated-config.json`'s own `theme` key -
 * `scripts/generate-design-tokens.mjs` emits it from the exact same
 * `build.config.yaml` `colors`/`radius`/`duration`/`easing` values it
 * already reads to write `shared/generated-tokens.css`'s CSS custom
 * properties, reshaped into `RuntimeTheme`'s own nested shape. This used
 * to be a hand-maintained mirror (independently hardcoded JS literals,
 * one comment per key naming the YAML path/CSS variable it was supposed
 * to match) - a real, documented drift risk: nothing enforced the two
 * representations staying in sync if `build.config.yaml` ever changed
 * without this file being updated in the same commit.
 * `builtInLightboxCaptionConfig` right below already established this
 * exact pattern (reading `generated-config.json` directly rather than
 * re-transcribing `math.font`/`lightbox.caption.*`); `builtInTheme` now
 * follows it too, closing the one remaining case of this same
 * duplication.
 */
export const builtInTheme: RuntimeTheme = generatedConfig.theme;

/** `shared/generated-config.json` is already the single JS-consumable source for these - read directly rather than re-transcribed. */
export const builtInLightboxCaptionConfig: RuntimeLightboxCaptionConfig = {
  maxShareOfAvailable: generatedConfig.lightboxCaptionMaxShareOfAvailable,
  toggleAllowanceLines: generatedConfig.lightboxCaptionToggleAllowanceLines,
  minViableLines: generatedConfig.lightboxCaptionMinViableLines,
  safetyMarginPx: generatedConfig.lightboxCaptionSafetyMarginPx,
};

export const builtInBuildConfig: BuildConfig = {
  math: {
    // shared/generated-config.json's `mathFont` (from build.config.yaml's
    // `math.font`) - `as MathFont | null` because the JSON file's type is
    // widened to plain `string` by `resolveJsonModule`; the actual value
    // is validated against this same union at build time by
    // generate-design-tokens.mjs's own VALID_MATH_FONTS check.
    font: (generatedConfig.mathFont ?? null) as MathFont | null,
    // shared/generated-config.json's `mathSize` (from build.config.yaml's
    // `math.size`, the same value generated-tokens.css's --met-math-size
    // already carries) - previously a hand-mirrored string literal here,
    // the same drift risk the theme tokens above already had and were
    // fixed for.
    size: generatedConfig.mathSize,
  },
};

/** Extracts the plain number out of a CSS px value (`"6px"` -> `6`) - throws loudly on anything else, since every caller here passes a literal from `builtInTheme` above, not untrusted input. */
export function parsePxToken(token: string, source: string): number {
  const match = /^(-?\d+(?:\.\d+)?)px$/.exec(token);
  if (!match) {
    throw new Error(
      `builtInConfig: expected a plain px value for ${source}, got ${JSON.stringify(token)}`,
    );
  }
  return Number(match[1]);
}

/** Extracts seconds out of a CSS ms duration (`"260ms"` -> `0.26`) - `hoverDuration`'s prop contract is documented in seconds (see propGroups.ts), while every CSS token here is written in ms. */
export function parseMsTokenToSeconds(token: string, source: string): number {
  const match = /^(-?\d+(?:\.\d+)?)ms$/.exec(token);
  if (!match) {
    throw new Error(
      `builtInConfig: expected a plain ms duration for ${source}, got ${JSON.stringify(token)}`,
    );
  }
  return Number(match[1]) / 1000;
}

/**
 * `shared/figure-base.css`'s `:host` block, `--met-figure-border-color`.
 * Unlike accentColor/background/radius/hoverDuration above, this is NOT a
 * `build.config.yaml` tier-1 token reference - it's a component-tier
 * default hardcoded directly in that CSS file, so there is no
 * `builtInTheme` entry to derive it from either; mirrored here as its own
 * named constant instead of an inline string so its one call site below
 * reads as "the figure border color default", not a bare magic string.
 */
const FIGURE_BASE_BORDER_COLOR = "rgba(0, 0, 0, 1)";

/**
 * Defaults shared by every `configurableDefault: true` `FrameProps` key,
 * as `FigureGrid.tsx` still actually renders them today - see
 * `src/contracts/propGroups.ts`'s `FRAME_PROP_CONTRACT`, whose header
 * comment explains why `figureContract` no longer spreads this verbatim
 * for `captionAlign`/`loadAnimation`/`lightbox`/`zoomable`: `Figure.tsx`
 * adopted design.md §19's redesigned baseline for those four
 * (architecture overhaul phase 4b), `FigureGrid.tsx` hasn't yet.
 * `figureDefaults` below overrides just those four keys after spreading
 * this object, the config-value counterpart of `figure.contract.ts`
 * doing the same at the contract-entry level; `figureGridDefaults` uses
 * this object unmodified, since it's still fully accurate there.
 *
 * `captionAlign`, `variant`, and `hoverEffect` are `configurableDefault:
 * true` but deliberately have no literal `default` in `FRAME_PROP_CONTRACT`
 * (see that file's own header comment) - and, unlike radius/accentColor/
 * background/hoverDuration below, they don't resolve through a CSS custom
 * property either. Their real "unset" runtime behavior (no forced text
 * alignment, no chrome-preset modifier class, no hover effect active) IS
 * the built-in default. Recorded explicitly as `undefined` rather than
 * omitted so `builtInConfig.test.ts`'s "every configurableDefault key has
 * a corresponding entry" check sees a real entry here, not a silently
 * missing one indistinguishable from an oversight.
 */
const frameDefaults = {
  captionAlign: undefined,
  captionStyle: "default",
  captionTextWrap: "pretty",
  captionJustify: "responsive",
  captionMinWidth: 320,
  captionPosition: "bottom",
  captionDivider: "auto",
  variant: undefined,
  radius: parsePxToken(
    builtInTheme.radius.md,
    "figure-base.css :host --met-figure-radius",
  ),
  shadow: "none",
  accentColor: builtInTheme.colors.accent,
  background: builtInTheme.colors.surface,
  borderWidth: 0,
  borderColor: FIGURE_BASE_BORDER_COLOR,
  borderOpacity: 0.08,
  hoverEffect: undefined,
  hoverIntensity: 1,
  hoverDuration: parseMsTokenToSeconds(
    builtInTheme.motion.duration.fast,
    "figure-base.css :host --met-figure-hover-duration (references --met-duration-fast)",
  ),
  loadAnimation: "none",
  lightbox: false,
  zoomable: false,
  maxZoom: 4,
} as const;

// Explicit `: FigureDefaults` (etc.) type annotations below, not
// `satisfies` - `satisfies` checks assignability but keeps the binding's
// OWN inferred (literal-narrowed) type, which would make e.g.
// `figureDefaults.lightbox`'s type `false` instead of `boolean` -
// correct for this object in isolation, but wrong for every downstream
// consumer (resolveDefaults.ts's `override` parameter included) that
// needs to assign an arbitrary `boolean` into it. An explicit annotation
// gets the same literal-typo protection at the call site (the object
// literal is still checked against the annotated type) while keeping the
// exported binding's type the intentionally-wide one.
export const figureDefaults: FigureDefaults = {
  ...frameDefaults,
  // design.md §19's redesigned baseline (architecture overhaul phase
  // 4b) - see this file's own note above on `frameDefaults` and
  // figure.contract.ts's identical override for why these four diverge
  // from FigureGrid's still-current values instead of changing them
  // there too.
  captionAlign: "left",
  loadAnimation: "fade-up",
  lightbox: true,
  zoomable: true,
  hideLightboxCaption: true,
  showLightboxCaption: false,
  fit: "responsive",
  captionOverlay: "none",
};

export const figureGridDefaults: FigureGridDefaults = {
  ...frameDefaults,
  // Matches <met-figure>: a grid is a shared, zoomable gallery by default.
  lightbox: true,
  zoomable: true,
  // FigureGrid.css :host --met-grid-columns
  columns: 6,
  // FigureGrid.css .met-figure-grid__item's own var(--met-grid-min-item-width, 200px) fallback.
  minItemWidth: 200,
  layout: "grid",
  // FigureGrid.tsx's own DEFAULT_JUSTIFIED_ROW_HEIGHT ("justified"
  // layout's solved-for target height). "row" layout has no equivalent
  // fixed/target height - see shared/useRowBalanceLayout.ts: every
  // item's own total rendered height (image + caption) is solved to
  // match the others, not preset.
  targetRowHeight: 220,
};

export const mathDefaults: MathDefaults = {
  display: false,
  align: undefined,
};

// Matches carousel.contract.ts's own literal `default`s exactly (verified
// by builtInConfig.test.ts, the same check every other component's
// defaults already get) - both are real, deliberately-chosen values
// (`autoplayDelay: 20000` specifically matches the legacy carousel's own
// `delay: 20000`, the design this component replaces - see
// Carousel.tsx's own header comment), not placeholders.
export const carouselDefaults: CarouselDefaults = {
  autoplay: true,
  autoplayDelay: 20_000,
};

// Byte-identical to Tabs.tsx's own destructuring defaults (verified by
// builtInConfig.test.ts) - `active`/`label` are excluded (see
// config.types.ts's own comment on `TabsDefaults`), matching Carousel's
// `initialSlide` exclusion above.
export const tabsDefaults: TabsDefaults = {
  activation: "auto",
  variant: "soft",
  orientation: "horizontal",
  fit: "content",
  overflow: "scroll",
  scrollControls: "auto",
  density: "auto",
  transition: "slide",
  transitionDuration: 220,
  syncUrl: true,
  history: "replace",
  loop: true,
  scrollActive: true,
  align: "start",
  size: "md",
  sticky: "auto",
  scrollOnChange: "auto",
  divider: true,
  // No literal default - an absent accent means "use the site's own
  // --met-color-accent token", exactly like Card's value-less `variant`.
  accent: undefined,
};

export const citeDefaults: CiteDefaults = {
  preview: true,
  smooth: true,
  highlight: true,
  collapse: "auto",
};

export const bibliographyDefaults: BibliographyDefaults = {
  variant: "plain",
  citationStyle: "author-year",
  contentSource: "auto",
  authorStyle: "meteo",
  marker: "auto",
  numbered: true,
  actions: "auto",
  backlinks: true,
  density: "compact",
  dividers: "auto",
  columns: "1",
  headingLevel: "none",
  previews: true,
};

export const xrefDefaults: XrefDefaults = {
  preview: true,
  smooth: true,
  highlight: true,
  format: "full",
};

// Every card.contract.ts prop with `configurableDefault: true` gets an
// explicit entry here - matching the established builtInConfig
// invariant every other component's own defaults object satisfies (see
// builtInConfig.test.ts's "every configurableDefault:true prop has a
// corresponding entry" check, which the card family was initially
// missing entirely). Where the prop has a literal contract `default`
// (variant/loading/hoverIntensity), or its own real default is a design
// token card-base.css/Card.css reference the SAME way `frameDefaults`
// above derives Figure's, that concrete value is recorded. Where the
// real default is genuinely "unset" (a `contextDependent` prop Card.tsx
// resolves itself from `variant` - imageFit/loadAnimation/hoverEffect -
// or a prop with no CSS-literal correspondence at all - imageRatio/
// imagePosition/fetchPriority/contentPadding, the last being `rem`-based
// with no established rem-to-px conversion helper here), the key is
// still present with an explicit `undefined` value, exactly like
// Figure's own `captionAlign`/`variant`/`hoverEffect` above.
export const cardDefaults: CardDefaults = {
  variant: "plain",
  background: builtInTheme.colors.surface,
  // card-base.css :host --met-card-media-bg's own literal CSS fallback
  // (`var(--met-color-surface-muted, #eee)` - no such token is actually
  // generated, so the fallback IS the real value).
  mediaBackground: "#eee",
  textColor: builtInTheme.colors.text,
  mutedColor: builtInTheme.colors.textMuted,
  accentColor: builtInTheme.colors.accent,
  radius: parsePxToken(
    builtInTheme.radius.md,
    "card-base.css :host --met-card-radius",
  ),
  shadow: "none",
  borderWidth: 0,
  borderColor: FIGURE_BASE_BORDER_COLOR,
  borderOpacity: 0.08,
  padding: 0,
  contentPadding: undefined,
  // card-base.css :host --met-card-title-size (1.0625rem) - same
  // "rem-based, no established rem-to-px conversion helper here" reason
  // as contentPadding above.
  titleSize: undefined,
  // Card.css .met-card__media's own literal CSS fallback
  // (`var(--met-card-image-height, 200px)`).
  imageHeight: 200,
  imageRatio: undefined,
  imageFit: undefined,
  imagePosition: undefined,
  // card-base.css :host --met-card-image-radius.
  imageRadius: 0,
  layout: undefined,
  mediaPosition: undefined,
  mediaWidth: undefined,
  appearance: undefined,
  density: undefined,
  textAlign: undefined,
  clickable: undefined,
  preset: undefined,
  loading: "lazy",
  fetchPriority: undefined,
  loadAnimation: undefined,
  hoverEffect: undefined,
  hoverIntensity: 1,
  hoverDuration: parseMsTokenToSeconds(
    builtInTheme.motion.duration.fast,
    "card-base.css :host --met-card-hover-duration (references --met-duration-fast)",
  ),
};

export const cardGridDefaults: CardGridDefaults = {
  layout: undefined,
  maxCardWidth: undefined,
  minCardWidth: 240,
  mediaTrack: "auto",
  fillWidth: true,
  // No literal contract default and no clean px correspondence (all
  // three are `rem`-based CSS fallbacks in card-grid.css, and `columns`'s
  // own CSS fallback, 999, is a "no effective cap" sentinel rather than a
  // real design default) - genuinely unset, like Card's own
  // `contentPadding` above.
  columns: undefined,
  gap: undefined,
  columnGap: undefined,
  rowGap: undefined,
};

export const cardSectionDefaults: CardSectionDefaults = {
  labelAlign: "left",
  // card-base.css :host --met-card-section-label-width (90px) is this
  // prop's real CSS-level default - not restated here, matching
  // cardGridDefaults's own rem/px-based CSS-fallback keys above, which
  // also stay genuinely unset rather than duplicating a value CSS
  // already owns.
  labelWidth: undefined,
};

export const builtInComponentDefaults: ComponentDefaultsConfig = {
  figure: figureDefaults,
  "figure-grid": figureGridDefaults,
  math: mathDefaults,
  carousel: carouselDefaults,
  tabs: tabsDefaults,
  cite: citeDefaults,
  bibliography: bibliographyDefaults,
  xref: xrefDefaults,
  "card-grid": cardGridDefaults,
  card: cardDefaults,
  "card-section": cardSectionDefaults,
};

/**
 * The complete built-in configuration - every `build`/`runtime` key
 * `ConfigShape` declares, always fully present (unlike a real override,
 * which is a `DeepPartial<ConfigShape>` - see `config.types.ts` and
 * `resolveDefaults.ts`).
 *
 * Not yet consumed by any component's actual rendering - `Figure.tsx`/
 * `FigureGrid.tsx`/`Math.tsx` still use their own inline destructuring
 * defaults (`captionStyle = "default"`, etc.), which happen to already
 * match every value recorded here (verified by `builtInConfig.test.ts`
 * cross-checking each contract's own literal `default`). Wiring real
 * rendering to consume this object is Phase 4 - this phase only
 * establishes the object and proves its shape is correct.
 */
export const builtInConfig: ConfigShape = {
  build: builtInBuildConfig,
  runtime: {
    theme: builtInTheme,
    components: builtInComponentDefaults,
    lightbox: {
      caption: builtInLightboxCaptionConfig,
    },
  },
};
