export type TextProps = {
  /** Shorthand for `align="justify"`. */
  justify?: boolean;
  /** Sets `text-align` on the wrapped content. */
  align?: "start" | "end" | "left" | "right" | "center" | "justify";
  /** Sets the CSS `text-wrap` value on the wrapped content. */
  wrap?: "wrap" | "nowrap" | "balance" | "pretty" | "stable";
  /** Sets `text-transform` on the wrapped content. */
  case?: "upper" | "lower" | "title";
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
// Storybook docs, and gives typed `justify`/`align`/`wrap`/`case`
// accessor properties for JS/programmatic authoring - not because
// anything here needs it to render correctly.
