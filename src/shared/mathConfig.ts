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

/**
 * Optional TeX packages a page may load on demand (build.config.yaml
 * math.packages, resolved against optionalPackages.mjs's defaults at build
 * time). Permission only: a package still downloads only when an
 * expression on the page uses one of its commands.
 */
export const MATH_PACKAGES: Readonly<Record<string, boolean>> =
  (generatedConfig as { mathPackages?: Record<string, boolean> })
    .mathPackages ?? {};

export type MathNumbering = "none" | "ams" | "all";

/** build.config.yaml math.numbering (always "none" for KaTeX builds). */
export const MATH_NUMBERING: MathNumbering =
  (generatedConfig as { mathNumbering?: MathNumbering }).mathNumbering ??
  "none";
