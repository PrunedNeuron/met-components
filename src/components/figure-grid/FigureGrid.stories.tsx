import type { Meta, StoryObj } from "@storybook/react-vite";
import { FigureGrid } from "./FigureGrid";

const meta = {
  title: "FigureGrid",
  component: FigureGrid,
  tags: ["autodocs"],
  parameters: {
    layout: "padded",
    docs: {
      description: {
        component:
          "A grid or row of images sharing one gallery lightbox " +
          "(prev/next navigation, counter). Shares its styling props with " +
          "`<met-figure>` via `shared/frameProps.ts`. The `images` prop is a " +
          'JSON array in wiki markup (`images=\'[{"src":"...","alt":"..."}]\'`).',
      },
    },
  },
  args: {
    images: Array.from({ length: 6 }, (_, i) => ({
      src: `https://picsum.photos/seed/d${i + 1}/300/300`,
      alt: `Dendrite ${i + 1}`,
    })),
    title: "Figure 7",
    caption: "Simulated dendrites and plates.",
    captionAlign: "center",
    columns: 3,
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

export const RowLayout: Story = {
  name: 'layout="row"',
  args: {
    layout: "row",
    rowHeight: 160,
    columns: undefined,
  },
};
