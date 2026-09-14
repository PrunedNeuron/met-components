/**
 * Translates the `fit` prop (today's `"cover" | "responsive" | "original"`
 * vocabulary, plus its legacy pre-rename string values) into the
 * `natural`/`fit` modifier tokens the CSS actually keys off - shared by
 * Figure (its own image) and FigureGrid (each grid item, now that every
 * item accepts the full set of Figure props - see FigureGrid.tsx's
 * GridImage type). Mutates `applied` in place, matching
 * shared/modifiers.ts's existing `addKnownModifier` convention, and
 * returns the fit value actually used (explicit prop, or the resolved
 * default) - Figure.tsx's own SVG-intrinsic-size-detection effect needs
 * that to know whether `fit="original"` is in effect even when it came
 * from a default rather than an explicit prop.
 */
export function resolveFitModifier(
  fit: string | undefined,
  applied: Set<string>,
  defaultFit: "cover" | "responsive" | "original",
): string | undefined {
  const explicitFitModifier = applied.has("natural") || applied.has("fit");
  const effectiveFit = fit ?? (explicitFitModifier ? undefined : defaultFit);
  if (effectiveFit === "responsive" || effectiveFit === "natural") {
    applied.add("natural");
  } else if (effectiveFit === "original") {
    applied.add("fit");
  } else if (effectiveFit === "fit") {
    // Legacy value re-pointed to "responsive" rather than "original" -
    // never crop by default, regardless of which legacy spelling is used.
    applied.add("natural");
  }
  // effectiveFit === "cover" (or undefined with an explicit fit modifier
  // already applied by the caller) needs no modifier at all - cover is
  // the base, un-modified look.
  return effectiveFit;
}
