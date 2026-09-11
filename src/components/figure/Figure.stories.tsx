import type { Meta, StoryObj } from "@storybook/react-vite";
import { Figure } from "./Figure";

const meta = {
  title: "Figure",
  component: Figure,
  tags: ["autodocs"],
  parameters: {
    layout: "padded",
    docs: {
      description: {
        component:
          "A single image with a caption, optional lightbox (zoom/pan), " +
          "and extensive styling props. This page documents the underlying " +
          "`Figure` React component — the source of truth for `<met-figure>`'s " +
          "props. In a wiki page, every prop below is written as a kebab-case " +
          "HTML attribute (`captionAlign` → `caption-align`) via the DokuWiki " +
          "`<met figure ...>` shorthand or raw `<met-figure ...>` HTML.",
      },
    },
  },
  args: {
    src: "https://picsum.photos/seed/station/900/500",
    title: "Figure 1",
    caption: "Clean room with satellite instruments.",
    width: 600,
  },
} satisfies Meta<typeof Figure>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {};

export const CardVariant: Story = {
  name: 'variant="card"',
  args: {
    src: "https://picsum.photos/seed/card/900/500",
    title: "Figure 2",
    caption: "Card style with a subtle border and shadow.",
    variant: "card",
    hoverEffect: "zoom",
  },
};

export const OverlayOnHover: Story = {
  name: 'captionOverlay="hover"',
  args: {
    src: "https://picsum.photos/seed/overlay/900/500",
    title: "Figure 3",
    caption: "Caption revealed on hover, overlaid on the image.",
    captionOverlay: "hover",
  },
};

export const Lightbox: Story = {
  args: {
    src: "https://picsum.photos/seed/lightbox/1200/700",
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
    src: "https://picsum.photos/seed/side/900/500",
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
    src: "https://picsum.photos/seed/mathfig/900/500",
    title: "Figure 6",
    caption:
      "Radiative flux follows $F = \\sigma T^4$, the Stefan-Boltzmann law.",
    width: 700,
    variant: "card",
    captionAlign: "center",
  },
};

export const CaptionStyles: Story = {
  render: (args) => (
    <div
      style={{
        display: "grid",
        gap: "1.5rem",
        gridTemplateColumns: "repeat(auto-fit, minmax(220px, 1fr))",
      }}
    >
      {(
        [
          "default",
          "minimal",
          "badge",
          "quote",
          "eyebrow",
          "underline",
          "serif",
          "boxed",
        ] as const
      ).map((captionStyle) => (
        <Figure
          key={captionStyle}
          {...args}
          width={260}
          captionStyle={captionStyle}
          title={captionStyle}
        />
      ))}
    </div>
  ),
  args: {
    src: "https://picsum.photos/seed/captions/400/300",
    caption: "Sample caption text.",
  },
};
