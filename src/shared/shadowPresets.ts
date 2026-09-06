/**
 * Shadow presets shared by Figure and FigureGrid - previously an
 * identical, separately-maintained copy of this exact object in each
 * file. Both components apply this the same way: `shadow` prop -> preset
 * name -> this lookup -> `--met-figure-shadow` custom property.
 */
export const SHADOW_PRESETS: Record<string, string> = {
  none: "0 0 0 0 rgba(0, 0, 0, 0)",
  soft: "0 1px 2px rgba(0, 0, 0, 0.03), 0 4px 12px rgba(0, 0, 0, 0.04)",
  medium: "0 1px 2px rgba(0, 0, 0, 0.04), 0 8px 24px rgba(0, 0, 0, 0.07)",
  strong: "0 2px 4px rgba(0, 0, 0, 0.08), 0 16px 40px rgba(0, 0, 0, 0.14)",
};
