import type { Meta, StoryObj } from "@storybook/react-vite";
import { cardSectionContract } from "../../contracts/card-section.contract";
import { contractToArgTypes } from "../docs/contractToArgTypes";
import { RealElement, type RealElementSpec } from "../docs/RealElement";
import type { CardSectionProps } from "./CardSection";

/**
 * `<met-card-section>` is normally used inside a `<met-card>` (see
 * `Card.stories.tsx`) - these stories exercise it standalone to show its
 * three variants' own visible behavior in isolation.
 */
const meta = {
  title: "CardSection",
  args: {},
  argTypes: contractToArgTypes(cardSectionContract),
  render: (args) => {
    const attrs: Record<string, string> = {};
    if (args.variant) attrs.variant = args.variant;
    if (args.label) attrs.label = args.label;
    if (args.labelWidth) attrs["label-width"] = args.labelWidth;
    if (args.labelAlign) attrs["label-align"] = args.labelAlign;
    const spec: RealElementSpec = {
      name: "card-section",
      attrs,
      html:
        args.variant === "metadata"
          ? "University of Oklahoma, USA"
          : "<p>Physics-based QPE using polarimetric radars and commercial microwave links.</p>",
    };
    return (
      <RealElement
        spec={spec}
        style={{ display: "block", maxWidth: "360px" }}
      />
    );
  },
} satisfies Meta<CardSectionProps>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {};

export const Metadata: Story = {
  args: { variant: "metadata", label: "Place" },
};

export const MetadataRightAligned: Story = {
  args: { variant: "metadata", label: "Time Period", labelAlign: "right" },
};

/**
 * `variant="emphasis"` on real DokuWiki-shaped flow content (a plain
 * `<p>`, not a manually-authored `<strong>`) - exercises the actual
 * public API a DokuWiki author would write, the same way the other
 * stories exercise `variant="metadata"` through the real attribute
 * rather than hand-rolled markup.
 */
export const Emphasis: Story = {
  args: { variant: "emphasis" },
  render: (args) => {
    const attrs: Record<string, string> = {};
    if (args.variant) attrs.variant = args.variant;
    const spec: RealElementSpec = {
      name: "card-section",
      attrs,
      html: "<p>Core Objectives:</p>",
    };
    return (
      <RealElement
        spec={spec}
        style={{ display: "block", maxWidth: "360px" }}
      />
    );
  },
};

export const FlowContentWithList: Story = {
  render: () => {
    const spec: RealElementSpec = {
      name: "card-section",
      html: "<p><strong>Core Objectives:</strong></p><ul><li>Full exploitation of radar polarimetry</li><li>Improved processing of CML data</li></ul>",
    };
    return (
      <RealElement
        spec={spec}
        style={{ display: "block", maxWidth: "360px" }}
      />
    );
  },
};
