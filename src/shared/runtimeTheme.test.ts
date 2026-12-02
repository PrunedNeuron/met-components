import { describe, expect, it } from "vitest";
import type { RuntimeTheme } from "../config/config.types";
import {
  buildRuntimeThemeCss,
  buildRuntimeThemeOverrideCss,
} from "./runtimeTheme";

const theme: RuntimeTheme = {
  colors: {
    accent: "#123456",
    text: "#111111",
    textMuted: "#222222",
    surface: "#eeeeee",
    surfaceElevated: "#ffffff",
  },
  radius: { sm: "2px", md: "4px", lg: "8px" },
  motion: {
    duration: { instant: "50ms", fast: "150ms", normal: "300ms" },
    easing: { standard: "ease-out" },
  },
};

describe("buildRuntimeThemeCss", () => {
  it("emits a single :host rule", () => {
    const css = buildRuntimeThemeCss(theme);
    expect(css.trim().startsWith(":host {")).toBe(true);
    expect(css.trim().endsWith("}")).toBe(true);
  });

  it("maps every RuntimeTheme field to its exact CSS custom property name", () => {
    const css = buildRuntimeThemeCss(theme);
    expect(css).toContain("--met-color-accent: #123456;");
    expect(css).toContain("--met-color-text: #111111;");
    expect(css).toContain("--met-color-text-muted: #222222;");
    expect(css).toContain("--met-color-surface: #eeeeee;");
    expect(css).toContain("--met-color-surface-elevated: #ffffff;");
    expect(css).toContain("--met-radius-sm: 2px;");
    expect(css).toContain("--met-radius-md: 4px;");
    expect(css).toContain("--met-radius-lg: 8px;");
    expect(css).toContain("--met-duration-instant: 50ms;");
    expect(css).toContain("--met-duration-fast: 150ms;");
    expect(css).toContain("--met-duration-normal: 300ms;");
    expect(css).toContain("--met-easing-standard: ease-out;");
  });

  it("is parseable as real CSS by a CSSStyleSheet", () => {
    const sheet = new CSSStyleSheet();
    expect(() => sheet.replaceSync(buildRuntimeThemeCss(theme))).not.toThrow();
    expect(sheet.cssRules.length).toBe(1);
  });
});

describe("buildRuntimeThemeOverrideCss", () => {
  it("is empty without an override, so the site-aware tokens apply", () => {
    expect(buildRuntimeThemeOverrideCss(undefined)).toBe("");
    expect(buildRuntimeThemeOverrideCss({})).toBe("");
  });

  it("sets only the values the override gives", () => {
    const css = buildRuntimeThemeOverrideCss({
      colors: { accent: "#a0153e" },
      motion: { duration: { fast: "200ms" } },
    });
    expect(css).toContain("--met-color-accent: #a0153e;");
    expect(css).toContain("--met-duration-fast: 200ms;");
    expect(css).not.toContain("--met-color-text:");
  });
});
