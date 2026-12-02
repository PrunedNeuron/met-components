export type TextProps = {
  /** Stable native HTML id (a link target). */
  id?: string;
  /** Shorthand for `align="justify"`. */
  justify?: boolean;
  /** What justification reaches: running prose only (default), or everything. */
  justifyScope?: "prose" | "all";
  /** The narrowest column that stays justified (`none` = always). */
  justifyMin?: "none" | "sm" | "md" | "lg";
  /** Sets `text-align` on the wrapped content. */
  align?: "start" | "end" | "left" | "right" | "center" | "justify";
  /** Sets the CSS `text-wrap` value on the wrapped content. */
  wrap?: "wrap" | "nowrap" | "balance" | "pretty" | "stable";
  /** Sets `text-transform` on the wrapped content. */
  case?: "upper" | "lower" | "title" | "none";
  /** A ready-made typographic pattern. Individual props override it. */
  variant?:
    | "eyebrow"
    | "lead"
    | "display"
    | "subtitle"
    | "caption"
    | "muted"
    | "quote"
    | "title"
    | "kicker"
    | "overline"
    | "small"
    | "highlight"
    | "callout"
    | "pullquote";
  /** Font size relative to the surrounding text. */
  size?: "xs" | "sm" | "md" | "lg" | "xl" | "2xl";
  /** Font weight (300-700). */
  weight?: "light" | "normal" | "medium" | "semibold" | "bold";
  /** Sets `font-style: italic`. */
  italic?: boolean;
  /** Generic font family. */
  font?: "sans" | "serif" | "mono";
  /** Text color from the site palette. */
  tone?: "muted" | "accent" | "strong" | "primary" | "warning";
  /** Line height. */
  leading?: "none" | "tight" | "snug" | "normal" | "relaxed" | "loose";
  /** Letter spacing. */
  tracking?: "tighter" | "tight" | "normal" | "wide" | "wider" | "widest";
  /** `text-decoration-line`. */
  decoration?: "underline" | "overline" | "line-through" | "none";
  /** `font-variant-caps`. */
  caps?: "small" | "all-small";
  /** `font-variant-numeric`. */
  numeric?: "tabular" | "proportional" | "lining" | "oldstyle";
  /** `hyphens`. */
  hyphens?: "auto" | "manual" | "none";
  /** Clamps the text to this many lines. */
  lines?: "1" | "2" | "3" | "4" | "5" | "6";
  /** Newspaper-style columns (each at least 18rem). */
  columns?: "2" | "3";
  /** A drop cap on the first paragraph. */
  dropcap?: boolean;
  /** The real element the content renders as (server-side): a heading, blockquote, phrase element or paragraphs. */
  as?:
    | "p"
    | "span"
    | "h1"
    | "h2"
    | "h3"
    | "h4"
    | "h5"
    | "h6"
    | "blockquote"
    | "small"
    | "strong"
    | "em"
    | "mark";
  /** Renders the text as a real heading of this level. */
  headingLevel?: "1" | "2" | "3" | "4" | "5" | "6";
  /** The source of a quotation, rendered as `<figcaption><cite>`. */
  cite?: string;
  /** Caps the line length: `narrow` (~50ch), `reading` (~68ch) or `wide` (~85ch). */
  measure?: "narrow" | "reading" | "wide";
};

// `<met-text>` has deliberately no React component and no Shadow DOM at
// all - see `defineMetLightElement.ts`'s own header comment for the full
// reasoning (identical to `<met-tab>`'s: its light-DOM content, whatever
// it wraps, IS the entire point, and a shadow root with nothing
// projecting into it would stop that content from being part of the
// rendered tree the instant this upgrades).
//
// Unlike every other component in this library, `<met-text>` doesn't even
// need JavaScript for its own visual effect: `text-align`/`text-transform`/
// `text-wrap` are ordinary INHERITED CSS properties, so a plain global
// attribute-selector stylesheet (`dokuwiki-plugin/metcomponents/inc/text.css`,
// injected unconditionally by `action.php`) already produces the correct
// result directly from the server-rendered attributes, identically before
// and after this custom element ever registers. Registering it anyway
// (via `defineMetLightElement`, see `Text.element.ts`) is still worthwhile
// for consistency with the rest of this library - it's what makes `<met
// text ...>` a real entry in the component manifest/editor metadata/
// Storybook docs, and gives typed accessor properties (`justify`,
// `variant`, `size`, ...) for JS/programmatic authoring - not because
// anything here needs it to render correctly.
