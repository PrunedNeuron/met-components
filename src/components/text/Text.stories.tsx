import type { Meta, StoryObj } from "@storybook/react-vite";
import { textContract } from "../../contracts/text.contract";
import { contractToArgTypes } from "../docs/contractToArgTypes";
import { RealElement, type RealElementSpec } from "../docs/RealElement";
import type { TextProps } from "./Text";

const SAMPLE_PARAGRAPH =
  "A short wrapper for pure-CSS text manipulations. It surrounds ordinary flow content - a paragraph, a heading, a short phrase - and applies alignment, wrapping, or case transforms without needing a dedicated component for each one.";

/**
 * `<met-text>` has deliberately no React component (see `Text.tsx`'s own
 * header comment) - like `<met-tab>`, it registers only via
 * `defineMetLightElement.ts`, with no shadow root and no render step at
 * all, so there is no `component:` to reference here. Every attribute is
 * a pure-CSS no-op switch (see `dokuwiki-plugin/metcomponents/inc/text.css`) -
 * these stories exist to show each one's visible effect, not to exercise
 * any JavaScript behavior.
 */
const meta = {
  title: "Text",
  args: {},
  argTypes: contractToArgTypes(textContract),
  render: (args) => {
    const attrs: Record<string, string> = {};
    if (args.justify) attrs.justify = "";
    if (args.align !== undefined) attrs.align = args.align;
    if (args.wrap !== undefined) attrs.wrap = args.wrap;
    if (args.case !== undefined) attrs.case = args.case;
    const spec: RealElementSpec = {
      name: "text",
      attrs,
      html: `<p>${SAMPLE_PARAGRAPH}</p>`,
    };
    return (
      <RealElement
        spec={spec}
        style={{ display: "block", maxWidth: "320px" }}
      />
    );
  },
} satisfies Meta<TextProps>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {};

export const Justify: Story = {
  args: { justify: true },
};

export const Align: Story = {
  args: { align: "center" },
};

export const Wrap: Story = {
  args: { justify: true, wrap: "pretty" },
};

export const UpperCase: Story = {
  args: { case: "upper" },
};

export const TitleCase: Story = {
  args: { case: "title" },
};

export const InlinePhrase: Story = {
  render: () => {
    const spec: RealElementSpec = {
      name: "text",
      attrs: { case: "upper" },
      html: "IMPORTANT",
    };
    return (
      <p>
        This sentence contains an inline <RealElement spec={spec} /> phrase,
        proving `&lt;met-text&gt;` doesn't force a block-level layout on its
        own.
      </p>
    );
  },
};
