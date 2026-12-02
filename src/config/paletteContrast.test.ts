import { describe, expect, it } from "vitest";
import generated from "../shared/generated-config.json";

/** WCAG 2.x relative luminance of a `#rrggbb` color. */
function luminance(hex: string): number {
  const [r, g, b] = [1, 3, 5].map((i) => {
    const c = Number.parseInt(hex.slice(i, i + 2), 16) / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  }) as [number, number, number];
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

function contrast(a: string, b: string): number {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x) as [
    number,
    number,
  ];
  return (hi + 0.05) / (lo + 0.05);
}

// The surfaces text actually sits on: the elevated surface, the host
// site's subtle surface (#f6f8fa, table header/stripe tint) and the
// general surface token.
const { colors } = generated.theme;
const SURFACES = [colors.surfaceElevated, "#f6f8fa", colors.surface];

describe("built-in palette contrast (WCAG AA, 4.5:1 for body text)", () => {
  for (const [name, ink] of [
    ["text", colors.text],
    ["textMuted", colors.textMuted],
    ["accent", colors.accent],
  ] as const) {
    for (const surface of SURFACES) {
      // Accent is link/focus color on the reading surfaces; on the grey
      // `surface` token it only ever marks UI (focus rings, rules), where
      // WCAG asks 3:1 (non-text contrast).
      const min = name === "accent" && surface === colors.surface ? 3 : 4.5;
      it(`${name} ${ink} on ${surface} >= ${min}:1`, () => {
        expect(contrast(ink, surface)).toBeGreaterThanOrEqual(min);
      });
    }
  }
});
