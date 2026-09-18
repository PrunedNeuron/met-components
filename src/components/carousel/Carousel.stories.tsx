import type { Meta, StoryObj } from "@storybook/react-vite";
import { carouselContract } from "../../contracts/carousel.contract";
import { contractToArgTypes } from "../docs/contractToArgTypes";
import { RealElement, type RealElementSpec } from "../docs/RealElement";
import {
  sampleRadarTile,
  sampleSatelliteView,
  sampleSynopticChart,
} from "../docs/sampleImages";
import { Carousel } from "./Carousel";

const DEFAULT_SLIDES: RealElementSpec[] = [
  {
    name: "carousel-slide",
    attrs: {
      src: sampleSynopticChart(1200, 700),
      title: "00Z surface analysis",
      href: "https://example.org/case-study",
    },
    body: "A deepening low with a tightening pressure gradient — gale-force gusts expected along the coast.",
  },
  {
    name: "carousel-slide",
    attrs: { src: sampleSatelliteView(1200, 700), title: "Infrared composite" },
    body: "Convective banding wrapping into the circulation center.",
  },
  {
    name: "carousel-slide",
    attrs: { src: sampleRadarTile(6, 1200, 700), title: "Base reflectivity" },
    body: "A bow echo tracking east-northeast at 45 kt.",
  },
];

/**
 * Every other page's stories render the plain React component directly -
 * Carousel can't: it reads its slides from real light-DOM children of the
 * element its `container` (a ShadowRoot) prop wraps, never from React
 * props (see `useCarouselSlides.ts`'s own comment), so a bare `<Carousel/>`
 * with no ShadowRoot host has no slides to show, by construction, not a
 * story-authoring gap. `RealElement` mounts the REAL, registered
 * `<met-carousel>`/`<met-carousel-slide>` custom elements instead - exactly
 * what `Carousel.mdx`'s embedded `<Playground>` also does (see that file's
 * own comment), just without the editable-source panel, so every story
 * here demonstrates exactly what a real wiki page renders.
 */
function specFor(
  args: {
    label?: string;
    autoplay?: boolean;
    autoplayDelay?: number;
    initialSlide?: number;
  },
  slides: RealElementSpec[],
): RealElementSpec {
  const attrs: Record<string, string> = {};
  if (args.label !== undefined) attrs.label = args.label;
  if (args.autoplay !== undefined) attrs.autoplay = String(args.autoplay);
  if (args.autoplayDelay !== undefined) {
    attrs["autoplay-delay"] = String(args.autoplayDelay);
  }
  if (args.initialSlide !== undefined) {
    attrs["initial-slide"] = String(args.initialSlide);
  }
  return { name: "carousel", attrs, children: slides };
}

const meta = {
  title: "Carousel",
  component: Carousel,
  parameters: {
    layout: "padded",
  },
  args: {
    label: "Case study highlights",
    autoplay: true,
    autoplayDelay: 6000,
    initialSlide: 0,
  },
  argTypes: {
    ...contractToArgTypes(carouselContract),
    container: { table: { disable: true } },
  },
  render: (args) => <RealElement spec={specFor(args, DEFAULT_SLIDES)} />,
} satisfies Meta<typeof Carousel>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {};

export const AutoplayOff: Story = {
  name: 'autoplay="false"',
  args: {
    autoplay: false,
  },
};

export const SingleSlide: Story = {
  render: (args) => (
    <RealElement spec={specFor(args, [DEFAULT_SLIDES[0] as RealElementSpec])} />
  ),
};

/**
 * Constrains the carousel's own width to ~360px inside an otherwise full
 * Storybook canvas - proving the responsive tiers below respond to the
 * COMPONENT's own available width (via `@container met-carousel` in
 * Carousel.css), not the browser viewport, which stays whatever size the
 * Storybook window itself is.
 */
export const NarrowContainer: Story = {
  name: "Narrow container (~360px)",
  render: (args) => (
    <div style={{ width: 360 }}>
      <RealElement spec={specFor(args, DEFAULT_SLIDES)} />
    </div>
  ),
};
