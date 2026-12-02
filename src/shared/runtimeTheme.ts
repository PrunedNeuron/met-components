import type { RuntimeTheme } from "../config/config.types";

/**
 * Builds a `:host { --met-color-accent: ...; ... }` rule from a
 * `RuntimeTheme`, mapping each field onto the exact Tier-1 custom
 * property name `generated-tokens.css` (build-time) already defines -
 * see that file's own header comment for the full list.
 *
 * Setting these as a `:host` rule (not a `:root`/document-level one) is
 * deliberate, not incidental: every component's own base stylesheet
 * already sets these same custom properties directly on `:host` (from
 * `generated-tokens.css`), and a directly-matching rule always wins over
 * mere inheritance from a page-level ancestor regardless of either
 * rule's specificity - only another rule that also directly targets the
 * host can override it. `custom-elements/defineMetElement.ts` appends
 * this sheet (via `shared/stylesheets.ts`'s `getSheet`/`updateSheet`,
 * the same "one shared, mutable, adopted-by-reference sheet" pattern
 * MathJax's own adaptive CHTML stylesheet uses) AFTER each component's
 * base sheets, so it wins the source-order tiebreak at equal specificity.
 *
 * Values are interpolated into raw CSS with no escaping - the same trust
 * boundary `scripts/generate-design-tokens.mjs` already applies to
 * `build.config.yaml`'s own color strings at build time: a site admin's
 * runtime config, never anonymous wiki-author content (that distinction
 * is what `PropSecurityCategory`/`buildSafeAttrString()` exist for on
 * the DokuWiki-authoring side - see docs/ARCHITECTURE.md §10).
 */
export function buildRuntimeThemeCss(theme: RuntimeTheme): string {
  return `:host {
  --met-color-accent: ${theme.colors.accent};
  --met-color-text: ${theme.colors.text};
  --met-color-text-muted: ${theme.colors.textMuted};
  --met-color-surface: ${theme.colors.surface};
  --met-color-surface-elevated: ${theme.colors.surfaceElevated};
  --met-radius-sm: ${theme.radius.sm};
  --met-radius-md: ${theme.radius.md};
  --met-radius-lg: ${theme.radius.lg};
  --met-duration-instant: ${theme.motion.duration.instant};
  --met-duration-fast: ${theme.motion.duration.fast};
  --met-duration-normal: ${theme.motion.duration.normal};
  --met-easing-standard: ${theme.motion.easing.standard};
}`;
}

/** Theme field -> the custom property it sets. */
const THEME_PROPERTIES: [readonly string[], string][] = [
  [["colors", "accent"], "--met-color-accent"],
  [["colors", "text"], "--met-color-text"],
  [["colors", "textMuted"], "--met-color-text-muted"],
  [["colors", "surface"], "--met-color-surface"],
  [["colors", "surfaceElevated"], "--met-color-surface-elevated"],
  [["radius", "sm"], "--met-radius-sm"],
  [["radius", "md"], "--met-radius-md"],
  [["radius", "lg"], "--met-radius-lg"],
  [["motion", "duration", "instant"], "--met-duration-instant"],
  [["motion", "duration", "fast"], "--met-duration-fast"],
  [["motion", "duration", "normal"], "--met-duration-normal"],
  [["motion", "easing", "standard"], "--met-easing-standard"],
];

/**
 * Only the theme values a site's runtime config actually sets, as a
 * `:host` rule - an empty string when it sets none. Values it leaves out
 * keep the components' own tokens (generated-tokens.css), which defer to
 * the host site's design tokens: writing the full built-in theme here
 * (this sheet is adopted after every component sheet) would pin those
 * back to literals and stop figures from following the site's palette.
 */
export function buildRuntimeThemeOverrideCss(override: unknown): string {
  const lines: string[] = [];
  for (const [path, property] of THEME_PROPERTIES) {
    let value: unknown = override;
    for (const key of path) {
      value =
        value && typeof value === "object"
          ? (value as Record<string, unknown>)[key]
          : undefined;
    }
    if (typeof value === "string" && value.trim() !== "") {
      lines.push(`  ${property}: ${value};`);
    }
  }
  return lines.length ? `:host {\n${lines.join("\n")}\n}` : "";
}
