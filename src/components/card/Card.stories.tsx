import type { Meta, StoryObj } from "@storybook/react-vite";
import { cardContract } from "../../contracts/card.contract";
import { contractToArgTypes } from "../docs/contractToArgTypes";
import { RealElement, type RealElementSpec } from "../docs/RealElement";
import type { CardProps } from "./Card";

const SAMPLE_IMAGE =
  "data:image/svg+xml,%3Csvg xmlns=%27http://www.w3.org/2000/svg%27 width=%27400%27 height=%27300%27%3E%3Crect width=%27400%27 height=%27300%27 fill=%27%232f6feb%27/%3E%3C/svg%3E";

/**
 * `<met-card>` normally lives inside a `<met-card-grid>` (see
 * `CardGrid.stories.tsx` for the two real-world case studies proving
 * genericness), but every prop/variant is demonstrable on a single
 * standalone card too - a `<met-card>` with no grid ancestor simply
 * computes its own row span from its own section count.
 */
const meta = {
  title: "Card",
  args: {
    image: SAMPLE_IMAGE,
    alt: "A sample image",
    title: "Dr. Leonie von Terzi",
    subtitle: "University of Cologne, Germany",
  },
  argTypes: contractToArgTypes(cardContract),
  render: (args) => {
    const attrs: Record<string, string> = {};
    for (const [key, value] of Object.entries(args)) {
      if (value === undefined || value === "") continue;
      const kebab = key.replace(/[A-Z]/g, (c) => `-${c.toLowerCase()}`);
      attrs[kebab] = String(value);
    }
    const spec: RealElementSpec = {
      name: "card",
      attrs,
      children: [
        {
          name: "card-section",
          attrs: { variant: "metadata", label: "Place" },
          html: "Kochi University of Technology, Japan",
        },
        {
          name: "card-section",
          attrs: { variant: "metadata", label: "Time Period" },
          html: "16.06.2019 &ndash; 28.06.2019",
        },
      ],
    };
    // Width-constrained via a plain Storybook-only wrapper div, NOT via
    // `RealElement`'s own `style` prop - that prop is applied directly to
    // the real `<met-card>` host's own inline style (see RealElement.tsx's
    // own comment), which would permanently override Card.css's `:host {
    // display: grid; ... }` with `display: block` - the exact layout mode
    // the subgrid/row-span mechanism depends on. Production markup never
    // does this, so neither should the story: the host keeps its real
    // `display: grid`, and only an ordinary ancestor constrains width.
    return (
      <div style={{ maxWidth: "320px" }}>
        <RealElement spec={spec} />
      </div>
    );
  },
} satisfies Meta<CardProps>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {};

export const FlushVariant: Story = {
  args: { variant: "flush", imageFit: "fill" },
};

export const InsetVariant: Story = {
  args: { variant: "inset", imageFit: "cover" },
};

export const ExplicitOverridesBeatPreset: Story = {
  args: {
    variant: "flush",
    radius: 4,
    shadow: "none",
    background: "#ffffff",
  },
};

export const NoImage: Story = {
  args: { image: undefined },
};

export const HoverLiftAndZoom: Story = {
  args: { variant: "inset", hoverEffect: "lift zoom" },
};

export const EntranceAnimation: Story = {
  args: { loadAnimation: "fade-up" },
};

export const NoHref: Story = {
  args: { href: undefined },
};

export const WithHref: Story = {
  args: { href: "https://example.com/" },
};

export const ImageLoadError: Story = {
  args: { image: "https://example.invalid/does-not-exist.png" },
};
