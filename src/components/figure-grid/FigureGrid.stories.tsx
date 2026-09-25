import type { Meta, StoryObj } from "@storybook/react-vite";
import { figureGridContract } from "../../contracts/figure-grid.contract";
import { contractToArgTypes } from "../docs/contractToArgTypes";
import { sampleRadarTile } from "../docs/sampleImages";
import { FigureGrid } from "./FigureGrid";

const meta = {
  title: "FigureGrid",
  component: FigureGrid,
  parameters: {
    layout: "padded",
  },
  args: {
    images: Array.from({ length: 6 }, (_, i) => ({
      src: sampleRadarTile(i),
      alt: `Radar composite, +${i}0 min`,
    })),
    title: "Figure 7",
    caption: "Reflectivity evolution over a one-hour window.",
    captionAlign: "center",
    columns: 3,
  },
  argTypes: {
    ...contractToArgTypes(figureGridContract),
    // See Figure.stories.tsx's identical override.
    container: { table: { disable: true } },
  },
} satisfies Meta<typeof FigureGrid>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {};

export const WithLightbox: Story = {
  args: {
    variant: "outline",
    lightbox: true,
    loadAnimation: "fade-up",
  },
};

export const ModernVariant: Story = {
  name: 'variant="modern"',
  args: {
    variant: "modern",
    columns: 3,
  },
};

export const RowLayout: Story = {
  name: 'layout="row"',
  args: {
    layout: "row",
    rowHeight: 160,
    columns: undefined,
  },
};
