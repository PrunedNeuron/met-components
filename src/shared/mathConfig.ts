import generatedConfig from "./generated-config.json";

export type MathFont = "mathjax-newcm" | "mathjax-stix2" | "mathjax-fira";

/**
 * The build-time math.font choice from build.config.yaml, baked into
 * generated-config.json at build time. `null` means render with KaTeX;
 * any other value is a MathJax v4 font, rendered via mathjax/engine.ts.
 * Read once at module scope since this can't change without a rebuild.
 */
export const MATH_FONT: MathFont | null =
  (generatedConfig as { mathFont?: MathFont }).mathFont ?? null;

export const USING_MATHJAX = MATH_FONT !== null;

/**
 * Site-wide TeX macros from build.config.yaml's math.macros (validated at
 * build time by generate-design-tokens.mjs): `name: definition` or
 * `name: [definition, argumentCount]`. Empty unless the site defines some.
 */
export const MATH_MACROS: Record<string, string | [string, number]> =
  (
    generatedConfig as {
      mathMacros?: Record<string, string | [string, number]>;
    }
  ).mathMacros ?? {};
