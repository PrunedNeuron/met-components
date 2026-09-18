import type { PlaygroundPreset } from "./Playground";
import {
  sampleRadarTile,
  sampleSatelliteView,
  sampleSynopticChart,
} from "./sampleImages";

// Generated, dependency-free placeholder imagery (see sampleImages.ts) -
// NOT the real wiki imagery CaseStudies.mdx deliberately uses. The
// Playground's whole point is demonstrating markup MECHANICS (what does
// this attribute do?), not specific research content, so it should never
// depend on a third-party host being reachable - unlike CaseStudies.mdx,
// there's no value here in risking a real image failing to load and
// making the playground itself look broken.
const PHOTO_A = sampleSatelliteView(360, 220);
const PHOTO_B = sampleRadarTile(4, 360, 220);
const PHOTO_C = sampleRadarTile(11, 360, 220);

export const FIGURE_PRESETS: PlaygroundPreset[] = [
  {
    label: "Minimal",
    source: `<met figure
    src="${PHOTO_A}"
    title="Figure 1"
    caption="Edit this caption, or any attribute below, and watch the output update.">`,
  },
  {
    label: "Card + hover",
    source: `<met figure
    src="${PHOTO_A}"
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
    src="${PHOTO_A}"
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
    src="${PHOTO_A}"
    title="Figure 1"
    caption="$K_{DP} \\gt 2 ^\\circ \\mathrm{km}^{-1}$ can result from a broad range of particle number concentrations."
    width="420"
    variant="outline"
    caption-align="left">`,
  },
  {
    label: "Broken markup",
    source: `<met figure
    src="${PHOTO_A}"
    caption="Missing the closing quote on purpose>`,
  },
];

export const FIGURE_GRID_PRESETS: PlaygroundPreset[] = [
  {
    label: "Two-panel comparison",
    source: `<met figure-grid
    images='[
        {"src":"${PHOTO_B}","alt":"Convective cores"},
        {"src":"${PHOTO_C}","alt":"Stratiform precipitation"}
        ]'
    columns="2"
    caption="Left: convective cores. Right: surrounding stratiform region."
    variant="outline">`,
  },
  {
    label: "Row layout",
    source: `<met figure-grid
    images='[
        {"src":"${PHOTO_B}","title":"Panel A"},
        {"src":"${PHOTO_C}","title":"Panel B"}
        ]'
    layout="row"
    row-height="220"
    variant="card">`,
  },
  {
    label: "Lightbox gallery",
    source: `<met figure-grid
    images='[
        {"src":"${PHOTO_B}","title":"Frame 1"},
        {"src":"${PHOTO_C}","title":"Frame 2"}
        ]'
    columns="2"
    lightbox
    zoomable>`,
  },
  {
    label: "Broken JSON",
    source: `<met figure-grid
    images='[{"src":"${PHOTO_B}", "alt":"missing closing bracket"]'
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

const CHART_A = sampleSynopticChart(640, 360);
const CHART_B = sampleSatelliteView(640, 360);
const CHART_C = sampleRadarTile(6, 640, 360);

export const CAROUSEL_PRESETS: PlaygroundPreset[] = [
  {
    label: "Rich-body captions (preferred form)",
    source: `<met carousel label="Case study highlights">
    <met carousel-slide src="${CHART_A}" title="00Z surface analysis" href="https://example.org/case-study">
        A deepening low with a tightening pressure gradient — <strong>gale-force gusts</strong> expected along the coast.
    </met>
    <met carousel-slide src="${CHART_B}" title="Infrared composite">
        Convective banding wrapping into the circulation center.
    </met>
    <met carousel-slide src="${CHART_C}" title="Base reflectivity">
        A bow echo tracking east-northeast at 45 kt.
    </met>
</met>`,
  },
  {
    label: "Compact caption= attribute (legacy form)",
    source: `<met carousel label="Quick loop" autoplay-delay="6000">
    <met carousel-slide src="${CHART_A}" title="Frame 1" caption="Compact caption written as an attribute, not body content."></met>
    <met carousel-slide src="${CHART_B}" title="Frame 2" caption="Still valid — body content just takes priority when both are present."></met>
</met>`,
  },
  {
    label: "Autoplay off, single slide",
    source: `<met carousel label="Single-frame carousel" autoplay="false" initial-slide="0">
    <met carousel-slide src="${CHART_A}" title="Static frame" action-label="Read the full report" href="https://example.org/report" target="_blank">
        With autoplay off, arrows/keyboard/swipe are the only navigation.
    </met>
</met>`,
  },
];

export const UNIVERSAL_PRESETS: PlaygroundPreset[] = [
  FIGURE_PRESETS[1],
  FIGURE_GRID_PRESETS[0],
  MATH_PRESETS[1],
  {
    label: "Unknown component",
    source: `<met unknown-widget
    images='[{"src":"${PHOTO_B}"}]'>`,
  },
  FIGURE_PRESETS[FIGURE_PRESETS.length - 1],
].filter((preset): preset is PlaygroundPreset => preset !== undefined);
