import generatedConfig from "./generated-config.json";

export type MathFont = "mathjax-newcm" | "mathjax-stix2" | "mathjax-fira";

/**
 * The build-time math.font choice from build.config.yaml, threaded through
 * scripts/generate-design-tokens.mjs's generated-config.json (never fetched
 * or computed at runtime - see that file's own header comment). null means
 * "render with KaTeX", matching the config's own documented default
 * behavior; any other value is one of the MathJax v4 fonts, rendered via
 * src/shared/mathjax/engine.ts.
 *
 * Read once, at module scope, rather than per call site - this can never
 * change without a full rebuild, so there's nothing to gain from
 * re-reading generated-config.json's already-parsed value more than once.
 */
export const MATH_FONT: MathFont | null =
  (generatedConfig as { mathFont?: MathFont }).mathFont ?? null;

export const USING_MATHJAX = MATH_FONT !== null;
