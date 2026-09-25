import type { Meta, StoryObj } from "@storybook/react-vite";
import { figureContract } from "../../contracts/figure.contract";
import { contractToArgTypes } from "../docs/contractToArgTypes";
import {
  sampleSatelliteView,
  sampleSoundingProfile,
  sampleSynopticChart,
} from "../docs/sampleImages";
import { Figure } from "./Figure";

const meta = {
  title: "Figure",
  component: Figure,
  parameters: {
    layout: "padded",
  },
  args: {
    src: sampleSynopticChart(),
    title: "Figure 1",
    caption: "Surface pressure analysis, 00 UTC.",
    width: 600,
  },
  argTypes: {
    // Contract-derived descriptions/controls/defaults for every real
    // public prop (see contractToArgTypes.ts) - `container` below still
    // needs its own explicit override since it's a real function
    // parameter react-docgen-typescript infers directly from Figure.tsx's
    // own signature, not a contract prop (it's deliberately excluded from
    // FigureProps - see that file's own comment) - contractToArgTypes has
    // no entry for it to override, so it would otherwise still show up as
    // an undocumented, uncontrollable "container" prop.
    ...contractToArgTypes(figureContract),
    container: { table: { disable: true } },
  },
} satisfies Meta<typeof Figure>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {};

export const CardVariant: Story = {
  name: 'variant="card"',
  args: {
    src: sampleSatelliteView(),
    title: "Figure 2",
    caption: "Card style with a subtle border and shadow.",
    variant: "card",
    hoverEffect: "zoom",
  },
};

export const ModernVariant: Story = {
  name: 'variant="modern"',
  args: {
    src: sampleSatelliteView(),
    title: "Figure 2",
    caption:
      "A restrained academic card: secondary surface, thin border, clipped media, and a padded muted caption.",
    variant: "modern",
    width: 700,
  },
};

export const OverlayOnHover: Story = {
  name: 'captionOverlay="hover"',
  args: {
    src: sampleSatelliteView(),
    title: "Figure 3",
    caption: "Caption revealed on hover, overlaid on the image.",
    captionOverlay: "hover",
  },
};

export const Lightbox: Story = {
  args: {
    src: sampleSoundingProfile(900, 700),
    title: "Figure 4",
    caption: "Click to view full-size, in a dismissable overlay.",
    fit: "original",
    lightbox: true,
    zoomable: true,
    hoverEffect: "lift",
  },
};

export const SideBySide: Story = {
  name: 'position="side"',
  args: {
    src: sampleSatelliteView(),
    title: "Figure 5",
    caption:
      "Side-by-side layout: image and caption as two columns on wider screens.",
    position: "side",
    variant: "card",
    width: undefined,
  },
};

export const WithMathCaption: Story = {
  args: {
    src: sampleSynopticChart(),
    title: "Figure 6",
    caption:
      "Radiative flux follows $F = \\sigma T^4$, the Stefan-Boltzmann law.",
    width: 700,
    variant: "card",
    captionAlign: "center",
  },
};
