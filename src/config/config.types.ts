import type { BibliographyProps } from "../components/bibliography/Bibliography";
import type { CardProps } from "../components/card/Card";
import type { CardGridProps } from "../components/card-grid/CardGrid";
import type { CardSectionProps } from "../components/card-section/CardSection";
import type { CarouselProps } from "../components/carousel/Carousel";
import type { CiteProps } from "../components/cite/Cite";
import type { FigureProps } from "../components/figure/Figure";
import type { FigureGridProps } from "../components/figure-grid/FigureGrid";
import type { MathProps } from "../components/math/Math";
import type { TabsProps } from "../components/tabs/Tabs";
import type { XrefProps } from "../components/xref/Xref";
import type { bibliographyContract } from "../contracts/bibliography.contract";
import type { cardContract } from "../contracts/card.contract";
import type { cardGridContract } from "../contracts/card-grid.contract";
import type { cardSectionContract } from "../contracts/card-section.contract";
import type { carouselContract } from "../contracts/carousel.contract";
import type { citeContract } from "../contracts/cite.contract";
import type { PropContractEntry } from "../contracts/componentContract";
import type { figureContract } from "../contracts/figure.contract";
import type { figureGridContract } from "../contracts/figure-grid.contract";
import type { mathContract } from "../contracts/math.contract";
import type { tabsContract } from "../contracts/tabs.contract";
import type { xrefContract } from "../contracts/xref.contract";

/**
 * The runtime config-shape counterpart to a component contract's
 * `configurableDefault: true` props - `{ propName?: value }` for exactly
 * those keys. Which KEYS are included comes from the contract
 * (`ContractProps[K]["configurableDefault"]`); each key's VALUE type comes
 * back from `Props` itself, not from re-deriving it out of the contract
 * entry's own shape - matching componentContract.ts's own stated
 * principle ("the ordinary TypeScript prop type stays the source of truth
 * for shape/inference; a contract only *describes* it").
 *
 * This split matters, not just stylistically: `defineComponentContract`'s
 * `const C extends ComponentContract<Props>` type parameter preserves
 * every contract *literal* (see that function's own comment) - including
 * a boolean prop's `default: true`/`default: false` field. Reading a
 * prop's value type back out via `entry extends PropContractEntry<infer
 * V> ? V : never` would then infer `V` as that literal (`true`, not
 * `boolean`) for any prop whose contract entry happens to declare a
 * `default`, silently producing single-value types nothing could actually
 * assign a real override to (`hideLightboxCaption?: true` instead of
 * `hideLightboxCaption?: boolean`) - caught by resolveDefaults.test.ts
 * exercising a real `{ hideLightboxCaption: false }` override before this
 * fix.
 */
export type ConfigurableDefaultsOf<
  Props,
  ContractProps extends {
    [K in keyof Props]-?: PropContractEntry<Exclude<Props[K], undefined>>;
  },
> = {
  [K in keyof ContractProps as ContractProps[K]["configurableDefault"] extends true
    ? K
    : never]?: K extends keyof Props ? Exclude<Props[K], undefined> : never;
};

export type FigureDefaults = ConfigurableDefaultsOf<
  FigureProps,
  typeof figureContract.props
>;
export type FigureGridDefaults = ConfigurableDefaultsOf<
  FigureGridProps,
  typeof figureGridContract.props
>;
export type MathDefaults = ConfigurableDefaultsOf<
  MathProps,
  typeof mathContract.props
>;
// `carousel-slide` is deliberately excluded - it carries only content
// data (image/alt/title/caption/href), never `configurableDefault: true`
// props, so `ConfigurableDefaultsOf` over its contract would just be `{}`
// (see carousel-slide.contract.ts's own header comment: a slide is
// authored data, not something a site-wide config file has any reason to
// set collection-wide defaults for).
export type CarouselDefaults = ConfigurableDefaultsOf<
  CarouselProps,
  typeof carouselContract.props
>;
// `tab` is deliberately excluded, for the identical reason as
// `carousel-slide` above - its only props (`id`/`label`/`disabled`) carry
// per-instance authoring identity, never `configurableDefault: true`
// (see tab.contract.ts's own header comment).
export type TabsDefaults = ConfigurableDefaultsOf<
  TabsProps,
  typeof tabsContract.props
>;
// `text` is deliberately excluded, for the identical reason as `tab`
// above - `justify`/`align`/`wrap`/`case` are all per-instance authoring
// choices, never `configurableDefault: true` (see text.contract.ts's own
// header comment).
export type CiteDefaults = ConfigurableDefaultsOf<
  CiteProps,
  typeof citeContract.props
>;
export type BibliographyDefaults = ConfigurableDefaultsOf<
  BibliographyProps,
  typeof bibliographyContract.props
>;
export type XrefDefaults = ConfigurableDefaultsOf<
  XrefProps,
  typeof xrefContract.props
>;
export type CardDefaults = ConfigurableDefaultsOf<
  CardProps,
  typeof cardContract.props
>;
export type CardGridDefaults = ConfigurableDefaultsOf<
  CardGridProps,
  typeof cardGridContract.props
>;
export type CardSectionDefaults = ConfigurableDefaultsOf<
  CardSectionProps,
  typeof cardSectionContract.props
>;

/**
 * `runtime.components.<name>.defaults` for every registered component -
 * keyed by each contract's own `name` (the "manifest/config identifier",
 * per componentContract.ts), not its PascalCase TS type name, so this
 * matches the string a real `config.yaml`/JSON file would use.
 */
export type ComponentDefaultsConfig = {
  figure: FigureDefaults;
  "figure-grid": FigureGridDefaults;
  math: MathDefaults;
  carousel: CarouselDefaults;
  tabs: TabsDefaults;
  cite: CiteDefaults;
  bibliography: BibliographyDefaults;
  xref: XrefDefaults;
  "card-grid": CardGridDefaults;
  card: CardDefaults;
  "card-section": CardSectionDefaults;
};

/** The `math.font` build-time switch - see `build.config.yaml`'s own `math.font` comment and `src/shared/mathjax/engine.ts`'s `FONTS` map. `null` means "use KaTeX instead of MathJax". */
export type MathFont = "mathjax-newcm" | "mathjax-stix2" | "mathjax-fira";

/**
 * Build-time-only settings - baked into `generated-tokens.css`/
 * `generated-config.json` by `scripts/generate-design-tokens.mjs` and
 * never read again at runtime (see that script's own header comment).
 * Kept in this shared config shape anyway so `config.yaml` (design.md's
 * eventual single settings file) can document both tiers side by side,
 * even though only `runtime` below is ever actually parsed in the browser.
 */
export type BuildConfig = {
  math: {
    font: MathFont | null;
    /** Multiplies the surrounding text's font-size - see `build.config.yaml`'s own `math.size` comment. */
    size: string;
  };
};

/** Tier-1 global design tokens - see `shared/figure-base.css`'s `:host` block and `build.config.yaml`'s `colors`/`radius`/`duration`/`easing` keys, which these mirror 1:1 in shape. */
export type RuntimeThemeColors = {
  accent: string;
  text: string;
  textMuted: string;
  surface: string;
  surfaceElevated: string;
};

export type RuntimeThemeRadius = {
  sm: string;
  md: string;
  lg: string;
};

export type RuntimeThemeMotion = {
  duration: {
    instant: string;
    fast: string;
    normal: string;
  };
  easing: {
    standard: string;
  };
};

export type RuntimeTheme = {
  colors: RuntimeThemeColors;
  radius: RuntimeThemeRadius;
  motion: RuntimeThemeMotion;
};

/** Mirrors `build.config.yaml`'s `lightbox.caption.*` keys/comments - see `shared/useLightboxCaptionHeight.ts` for the algorithm these feed into. */
export type RuntimeLightboxCaptionConfig = {
  maxShareOfAvailable: number;
  toggleAllowanceLines: number;
  minViableLines: number;
  safetyMarginPx: number;
};

export type RuntimeConfig = {
  theme: RuntimeTheme;
  components: ComponentDefaultsConfig;
  lightbox: {
    caption: RuntimeLightboxCaptionConfig;
  };
};

/** The full config shape - what `src/config/builtInConfig.ts`'s code-owned object provides in full (every key present). */
export type ConfigShape = {
  build: BuildConfig;
  runtime: RuntimeConfig;
};

/**
 * Recursively makes every key of a plain-object config shape optional -
 * what an actual `config.yaml`/JSON override may look like: any subset of
 * `ConfigShape`, deep-merged onto `builtInConfig` by
 * `resolveDefaults.ts`/(later) the runtime config loader. Deliberately
 * simple: this project's config shape is plain nested objects and
 * primitives only (no arrays, no `Date`s, nothing needing special-cased
 * recursion), so a single conditional branch on `T extends object` is
 * enough - no need for a general-purpose deep-partial utility library.
 */
export type DeepPartial<T> = T extends object
  ? { [K in keyof T]?: DeepPartial<T[K]> }
  : T;

export type ConfigOverride = DeepPartial<ConfigShape>;
