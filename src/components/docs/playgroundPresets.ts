import type { PlaygroundPreset } from "./Playground";

// Real imagery from the live SPP2115 research wiki - same rationale as
// CaseStudies.mdx (see that file's own intro): a playground specifically
// about typing realistic wiki markup is more convincing, and more fun to
// experiment with, against real photographs than another generated SVG
// placeholder. Kept short/few so the textarea stays readable while editing.
const CORSIPP_SITE_PHOTO =
  "https://www2.meteo.uni-bonn.de/spp2115/lib/exe/fetch.php?media=projects:corsipp_prom_1_abstract.png";
const ICEPOLCKA_CONVECTIVE =
  "https://www2.meteo.uni-bonn.de/spp2115/lib/exe/fetch.php?media=projects:icepolcka_2025_lmu_2.png";
const ICEPOLCKA_STRATIFORM =
  "https://www2.meteo.uni-bonn.de/spp2115/lib/exe/fetch.php?media=projects:icepolcka_2025_lmu_3.png";

export const FIGURE_PRESETS: PlaygroundPreset[] = [
  {
    label: "Minimal",
    source: `<met figure
    src="${CORSIPP_SITE_PHOTO}"
    title="Figure 1"
    caption="Edit this caption, or any attribute below, and watch the output update.">`,
  },
  {
    label: "Card + hover",
    source: `<met figure
    src="${CORSIPP_SITE_PHOTO}"
    title="Figure 1"
    caption="A styled figure — try changing variant, hover-effect, or caption-style."
    width="420"
    variant="card"
    caption-align="center"
    hover-effect="lift zoom">`,
  },
  {
    label: "Lightbox + zoom",
    source: `<met figure
    src="${CORSIPP_SITE_PHOTO}"
    title="Figure 1"
    caption="Click to open the lightbox, then scroll to zoom or drag to pan."
    width="420"
    variant="card"
    lightbox
    zoomable
    max-zoom="6">`,
  },
  {
    label: "Math in caption",
    source: `<met figure
    src="${CORSIPP_SITE_PHOTO}"
    title="Figure 1"
    caption="$K_{DP} \\gt 2 ^\\circ \\mathrm{km}^{-1}$ can result from a broad range of particle number concentrations."
    width="420"
    variant="outline"
    caption-align="left">`,
  },
  {
    label: "Broken markup",
    source: `<met figure
    src="${CORSIPP_SITE_PHOTO}"
    caption="Missing the closing quote on purpose>`,
  },
];

export const FIGURE_GRID_PRESETS: PlaygroundPreset[] = [
  {
    label: "Two-panel comparison",
    source: `<met figure-grid
    images='[
        {"src":"${ICEPOLCKA_CONVECTIVE}","alt":"Convective cores"},
        {"src":"${ICEPOLCKA_STRATIFORM}","alt":"Stratiform precipitation"}
        ]'
    columns="2"
    caption="Left: convective cores. Right: surrounding stratiform region."
    variant="outline">`,
  },
  {
    label: "Row layout",
    source: `<met figure-grid
    images='[
        {"src":"${ICEPOLCKA_CONVECTIVE}","title":"Panel A"},
        {"src":"${ICEPOLCKA_STRATIFORM}","title":"Panel B"}
        ]'
    layout="row"
    row-height="220"
    variant="card">`,
  },
  {
    label: "Lightbox gallery",
    source: `<met figure-grid
    images='[
        {"src":"${ICEPOLCKA_CONVECTIVE}","title":"Frame 1"},
        {"src":"${ICEPOLCKA_STRATIFORM}","title":"Frame 2"}
        ]'
    columns="2"
    lightbox
    zoomable>`,
  },
  {
    label: "Broken JSON",
    source: `<met figure-grid
    images='[{"src":"${ICEPOLCKA_CONVECTIVE}", "alt":"missing closing bracket"]'
    columns="2">`,
  },
];

export const MATH_PRESETS: PlaygroundPreset[] = [
  {
    label: "Inline",
    source: `<met math tex="e_s(T)">`,
  },
  {
    label: "Display",
    source: `<met math tex="\\theta = T\\left(\\frac{p_0}{p}\\right)^{R_d/c_p}" display>`,
  },
  {
    label: "Invalid LaTeX",
    source: `<met math tex="\\frac{1}{" display>`,
  },
];

export const UNIVERSAL_PRESETS: PlaygroundPreset[] = [
  FIGURE_PRESETS[1],
  FIGURE_GRID_PRESETS[0],
  MATH_PRESETS[1],
  {
    label: "Unknown component",
    source: `<met carousel
    images='[{"src":"${ICEPOLCKA_CONVECTIVE}"}]'>`,
  },
  FIGURE_PRESETS[FIGURE_PRESETS.length - 1],
].filter((preset): preset is PlaygroundPreset => preset !== undefined);
