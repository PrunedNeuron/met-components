import type { Meta, StoryObj } from "@storybook/react-vite";
import { createElement, useEffect, useRef } from "react";
import { carouselContract } from "../../contracts/carousel.contract";
import { contractToArgTypes } from "../docs/contractToArgTypes";
import {
  sampleRadarTile,
  sampleSatelliteView,
  sampleSynopticChart,
} from "../docs/sampleImages";
import { Carousel } from "./Carousel";

type SlideSpec = {
  src: string;
  title: string;
  body: string;
  href?: string;
};

/**
 * Every other page's stories render the plain React component directly -
 * Carousel can't: it reads its slides from real light-DOM children of the
 * element its `container` (a ShadowRoot) prop wraps, never from React
 * props (see `useCarouselSlides.ts`'s own comment), so a bare `<Carousel/>`
 * with no ShadowRoot host has no slides to show, by construction, not a
 * story-authoring gap. This wrapper mounts the REAL, registered
 * `<met-carousel>` custom element instead and appends real
 * `<met-carousel-slide>` light-DOM children to it directly - exactly what
 * `Carousel.mdx`'s embedded `<Playground>` also does (see that file's own
 * comment), just without the editable-source panel, so every story here
 * demonstrates exactly what a real wiki page renders.
 */
function RealCarousel({
  label,
  autoplay,
  autoplayDelay,
  initialSlide,
  slides,
}: {
  label?: string;
  autoplay?: boolean;
  autoplayDelay?: number;
  initialSlide?: number;
  slides: SlideSpec[];
}) {
  const hostRef = useRef<HTMLElement | null>(null);

  useEffect(() => {
    let cancelled = false;
    Promise.all([
      import("./Carousel.element"),
      import("../carousel-slide/CarouselSlide.element"),
    ]).then(() => {
      if (cancelled) return;
      const host = hostRef.current;
      if (!host) return;
      host.replaceChildren(
        ...slides.map((slide) => {
          const el = document.createElement("met-carousel-slide");
          el.setAttribute("src", slide.src);
          el.setAttribute("title", slide.title);
          el.setAttribute("caption", slide.body);
          if (slide.href) el.setAttribute("href", slide.href);
          return el;
        }),
      );
    });
    return () => {
      cancelled = true;
    };
  }, [slides]);

  useEffect(() => {
    const host = hostRef.current;
    if (!host) return;
    if (label !== undefined) host.setAttribute("label", label);
    if (autoplay !== undefined) host.setAttribute("autoplay", String(autoplay));
    if (autoplayDelay !== undefined) {
      host.setAttribute("autoplay-delay", String(autoplayDelay));
    }
    if (initialSlide !== undefined) {
      host.setAttribute("initial-slide", String(initialSlide));
    }
  }, [label, autoplay, autoplayDelay, initialSlide]);

  return createElement("met-carousel", { ref: hostRef });
}

const DEFAULT_SLIDES: SlideSpec[] = [
  {
    src: sampleSynopticChart(1200, 700),
    title: "00Z surface analysis",
    body: "A deepening low with a tightening pressure gradient — gale-force gusts expected along the coast.",
    href: "https://example.org/case-study",
  },
  {
    src: sampleSatelliteView(1200, 700),
    title: "Infrared composite",
    body: "Convective banding wrapping into the circulation center.",
  },
  {
    src: sampleRadarTile(6, 1200, 700),
    title: "Base reflectivity",
    body: "A bow echo tracking east-northeast at 45 kt.",
  },
];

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
  render: (args) => (
    <RealCarousel
      label={args.label}
      autoplay={args.autoplay}
      autoplayDelay={args.autoplayDelay}
      initialSlide={args.initialSlide}
      slides={DEFAULT_SLIDES}
    />
  ),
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
    <RealCarousel
      label={args.label}
      autoplay={args.autoplay}
      autoplayDelay={args.autoplayDelay}
      initialSlide={args.initialSlide}
      slides={[DEFAULT_SLIDES[0] as SlideSpec]}
    />
  ),
};
