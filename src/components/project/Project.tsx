export type ProjectProps = {
  /**
   * `"card"` (default) is the polished CORSIPP-prototype surface;
   * `"plain"` drops every card-chrome default (background, border,
   * shadow, radius, clipping) while keeping the same width/container
   * behavior. Deliberately not an HTML boolean like `card="false"` - see
   * project.contract.ts's own comment.
   */
  variant?:
    | "card"
    | "plain"
    | "outlined"
    | "elevated"
    | "tinted"
    | "accent"
    | "glass";
  /**
   * `"article"` (default) is the polished scholarly-project composition
   * (hero gutter, a direct `<met-tabs>` child integrated edge-to-edge
   * and bounded by dividers, panel padding, a centered 930px reading
   * column). `"box"` preserves the plain generic-card behavior with no
   * structural gutters/tabs integration - see project.contract.ts's own
   * comment.
   */
  layout?: "article" | "box" | "centered" | "hero" | "split" | "stack";
  /** Named container width preset - see `maxWidth` for an exact pixel override. */
  width?: "reading" | "default" | "wide" | "full";
  /**
   * Exact `max-width`, overriding whatever `width` preset resolves to - a
   * bare number is pixels, a string may carry any CSS length unit (`"80%"`,
   * `"60rem"`) or a `min()`/`max()`/`clamp()`/`calc()` expression.
   */
  maxWidth?: number | string;
  /** Background surface token. */
  background?: "elevated" | "surface" | "transparent" | "accent-soft";
  /** Box-shadow elevation preset. */
  shadow?: "none" | "subtle" | "medium" | "strong";
  /** Outer border preset. */
  border?: "none" | "subtle" | "strong";
  /** Corner radius preset. */
  radius?: "none" | "sm" | "md" | "lg" | "xl";
  /** `overflow` - `"clip"` (default) lets nested full-width sections respect the card's own rounded corners. */
  overflow?: "clip" | "visible";
  /** Optional convenience inner padding - `"none"` (default) so children own their own spacing. */
  padding?: "none" | "sm" | "md" | "lg";
  /** Justifies the project's running prose (smart, responsive - see the contract). */
  justify?: boolean;
  /** With `justify`: running prose only (default), or everything. */
  justifyScope?: "prose" | "all";
  /** With `justify`: the narrowest column that stays justified. */
  justifyMin?: "none" | "sm" | "md" | "lg";
  /** Narrow screens: `"auto"` (default) dissolves the card frame, `"always"` keeps it. */
  frame?: "auto" | "always";
  /** Named combination of layout props (`"page"` = the production project page). */
  preset?: "page" | "card" | "article";
  /** Project name for structured data (defaults to the header's title). */
  name?: string;
  /** Research programme the project belongs to ("SPP 2115 PROM"). */
  program?: string;
  /** Funding organization ("Deutsche Forschungsgemeinschaft (DFG)"). */
  funder?: string;
  /** Institution carrying out the project (defaults to the header's first bold text). */
  institution?: string;
  /** Start date (`YYYY`, `YYYY-MM` or `YYYY-MM-DD`). */
  startDate?: string;
  /** End date (`YYYY`, `YYYY-MM` or `YYYY-MM-DD`). */
  endDate?: string;
  /** Comma-separated topics for structured data. */
  keywords?: string;
  /** Comma-separated absolute links to the project's records elsewhere (`sameAs`). */
  sameAs?: string;
  /** Grant/project number for structured data. */
  identifier?: string;
  /** Representative image for structured data; `logo` is the distinct organization logo. */
  image?: string;
  /** Organization logo for JSON-LD, distinct from representative and social images. */
  logo?: string;
  /** Explicit image used for Open Graph and Twitter previews. */
  socialImage?: string;
  /** Accessible description for the explicit Open Graph image. */
  socialImageAlt?: string;
  /** Emits the schema.org `ResearchProject` description (default on). */
  structuredData?: boolean;
};

// `<met-project>` has deliberately no React component and no Shadow DOM at
// all - the same reasoning as `<met-tab>`/`<met-text>` (see each of their
// own header comments, and `defineMetLightElement.ts`'s own header
// comment for the full mechanism): the arbitrary authored project page -
// a title, metadata, a `<met-tabs>` block, prose, figures, citations -
// wrapped inside it IS the entire point. A shadow root with nothing
// projecting into it would stop that content from being part of the
// rendered tree the instant this upgrades.
//
// Unlike `<met-text>`, `<met-project>`'s visual effect (background,
// border, shadow, radius, width, padding, overflow) is NOT expressed via
// ordinary inherited CSS properties - box-model properties never
// inherit - so it can't rely purely on a global attribute-selector
// stylesheet reaching descendant content the way `<met-text>`'s
// `text-align`/`text-transform`/`text-wrap` do. Instead,
// `dokuwiki-plugin/metcomponents/inc/project.css` targets `met-project`
// and its attributes DIRECTLY (not descendants), which still works
// correctly before this custom element ever registers - see that file's
// own header comment.
//
// `<met-project>` is registered via a small bespoke element
// (`Project.element.ts`), not the generic `defineMetLightElement`,
// because the numeric `max-width` prop needs one extra, genuinely
// project-specific side effect (writing `--met-project-max-width-attr` as
// an inline style) that no other light element in this project needs -
// see that file's own header comment for why this stays local rather
// than generalizing `defineMetLightElement` itself.
