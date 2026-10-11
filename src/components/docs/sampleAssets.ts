import {
  sampleRadarTile,
  sampleSatelliteView,
  sampleSoundingProfile,
  sampleSynopticChart,
} from "./sampleImages";

/**
 * The documentation's sample images as files (see
 * scripts/generate-docs-samples.mjs): every example references them by
 * these short, stable paths, served by Storybook from
 * .storybook/public/samples/. Generated, deterministic placeholder
 * imagery - never real research data, which only Case Studies uses.
 */
export const SAMPLE_ASSETS = [
  { file: "synoptic-chart.svg", dataUri: () => sampleSynopticChart(960, 600) },
  { file: "satellite-view.svg", dataUri: () => sampleSatelliteView(960, 600) },
  // The same view at three intrinsic widths, for the srcset/sizes example.
  ...([480, 900, 1600] as const).map((w) => ({
    file: `satellite-view-${w}.svg` as const,
    dataUri: () => sampleSatelliteView(w, Math.round((w * 5) / 8)),
  })),
  {
    file: "sounding-profile.svg",
    dataUri: () => sampleSoundingProfile(500, 900),
  },
  // An SVG with a viewBox but no width/height - the "no intrinsic size"
  // edge case Recipes demonstrates for fit="original".
  {
    file: "viewbox-only.svg",
    dataUri: () =>
      sampleRadarTile(9, 480, 360).replace(
        /%20width%3D%22480%22%20height%3D%22360%22/,
        "",
      ),
  },
  ...[1, 2, 3, 4, 5, 6].map((i) => ({
    file: `radar-${i}.svg`,
    dataUri: () => sampleRadarTile(i * 2, 480, 360),
  })),
] as const;

/** URL of a sample image as examples write it. */
export function sample(file: (typeof SAMPLE_ASSETS)[number]["file"]): string {
  return `samples/${file}`;
}
