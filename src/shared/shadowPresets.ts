/**
 * Elevation presets shared by every component with a `shadow` prop
 * (Figure, FigureGrid, Card, Table): `shadow` prop -> preset name -> this
 * lookup -> the component's own shadow custom property.
 *
 * Each preset is a themable token (`--met-shadow-soft`, ...) over a
 * literal default, so a site can retune the library's elevation in one
 * place. The defaults are deliberately lighter than the host site's own
 * `--shadow-sm/md/lg` (tuned for floating chrome such as menus): content
 * surfaces sit in the reading flow and should only lift a little.
 * `subtle` is accepted as another name for `soft` (the project
 * component's own spelling).
 */
const SOFT = "0 1px 2px rgba(0, 0, 0, 0.03), 0 4px 12px rgba(0, 0, 0, 0.04)";

export const SHADOW_PRESETS: Record<string, string> = {
  none: "0 0 0 0 rgba(0, 0, 0, 0)",
  soft: `var(--met-shadow-soft, ${SOFT})`,
  subtle: `var(--met-shadow-soft, ${SOFT})`,
  medium:
    "var(--met-shadow-medium, 0 1px 2px rgba(0, 0, 0, 0.04), 0 8px 24px rgba(0, 0, 0, 0.07))",
  strong:
    "var(--met-shadow-strong, 0 2px 4px rgba(0, 0, 0, 0.08), 0 16px 40px rgba(0, 0, 0, 0.14))",
};
