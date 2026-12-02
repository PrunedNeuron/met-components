/**
 * The class list of a figure-family caption: its BEM block plus one
 * modifier per authored caption option. Shared by `<met-figure>`'s own
 * caption, a FigureGrid item's caption and FigureGrid's collection
 * caption, which previously each built the same string by hand.
 *
 * `default` style, `wrap` wrapping and `responsive` justification are the
 * plain baseline and add no class.
 */
export function captionClassName(
  block: string,
  {
    align,
    style,
    wrap,
    justify,
    extra,
  }: {
    align?: string;
    style?: string;
    wrap?: string;
    justify?: string;
    /** Further classes (e.g. `met-fill-width`), placed after the block. */
    extra?: string;
  },
): string {
  return [
    block,
    extra,
    align && `${block}--${align}`,
    style && style !== "default" && `${block}--style-${style}`,
    wrap && wrap !== "wrap" && `${block}--wrap-${wrap}`,
    justify === "always" && `${block}--justify-always`,
  ]
    .filter(Boolean)
    .join(" ");
}
