import { create } from "storybook/theming";

// Mirrors this project's own design tokens (build.config.yaml ->
// generated-tokens.css), so the documentation site itself looks like it
// belongs to the same design system as the components it documents,
// rather than a generic default-purple Storybook install. Kept as plain
// literals (not imported from generated-tokens.css) since this file runs
// in Storybook's manager process, a separate build context from the
// preview iframe where the real component CSS is loaded (see preview.tsx).
const ACCENT = "#2f6feb";
const TEXT = "#17171a";
const TEXT_MUTED = "#45454b";
const SURFACE = "#eeeeef";

export default create({
  base: "light",

  brandTitle: "met-components",
  brandUrl: "https://github.com/PrunedNeuron/met-components",
  brandImage: "./met-logo.svg",
  brandTarget: "_self",

  fontBase:
    '"Inter", -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif',
  fontCode:
    '"JetBrains Mono", ui-monospace, SFMono-Regular, Menlo, Consolas, monospace',

  colorPrimary: ACCENT,
  colorSecondary: ACCENT,

  appBg: "#fafafa",
  appContentBg: "#ffffff",
  appPreviewBg: "#ffffff",
  appBorderColor: "rgba(23, 23, 26, 0.1)",
  appBorderRadius: 6,

  textColor: TEXT,
  textMutedColor: TEXT_MUTED,
  textInverseColor: "#ffffff",

  barTextColor: TEXT_MUTED,
  barSelectedColor: ACCENT,
  barHoverColor: ACCENT,
  barBg: "#ffffff",

  buttonBg: SURFACE,
  buttonBorder: "rgba(23, 23, 26, 0.12)",
  booleanBg: SURFACE,
  booleanSelectedBg: "#ffffff",

  inputBg: "#ffffff",
  inputBorder: "rgba(23, 23, 26, 0.16)",
  inputTextColor: TEXT,
  inputBorderRadius: 6,

  gridCellSize: 12,
});
