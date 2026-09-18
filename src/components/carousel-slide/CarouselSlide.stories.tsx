import type { Meta, StoryObj } from "@storybook/react-vite";
import { carouselSlideContract } from "../../contracts/carousel-slide.contract";
import { contractToArgTypes } from "../docs/contractToArgTypes";
import { sampleSynopticChart } from "../docs/sampleImages";
import { CarouselSlide } from "./CarouselSlide";

/**
 * `CarouselSlide` is deliberately headless (renders `null` - see its own
 * comment) and only ever meaningful as a `<met-carousel-slide>` light-DOM
 * child of a real `<met-carousel>` - see the `Carousel` page for every
 * live, functional demonstration of an actual slide rendering. This page
 * exists so `carousel-slide`'s full public API (Controls/`argTypes` below,
 * generated the same way as every other component's) is still documented
 * on its own, per-component page, matching every other entry in
 * `src/contracts/registry.ts`.
 */
const meta = {
  title: "CarouselSlide",
  component: CarouselSlide,
  args: {
    src: sampleSynopticChart(),
    title: "Frame 1",
    caption:
      "A caption, shown when this slide isn't nested in a live Carousel.",
  },
  argTypes: contractToArgTypes(carouselSlideContract),
} satisfies Meta<typeof CarouselSlide>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {};
