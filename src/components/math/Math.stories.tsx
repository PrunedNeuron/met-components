import type { Meta, StoryObj } from "@storybook/react-vite";
// biome-ignore lint/suspicious/noShadowRestrictedNames: matches the public <met-math> tag, see Math.tsx's own comment.
import { Math } from "./Math";

const meta = {
  title: "Math",
  component: Math,
  args: {
    tex: "E = mc^2",
  },
  argTypes: {
    // See Figure.stories.tsx's identical override.
    container: { table: { disable: true } },
  },
} satisfies Meta<typeof Math>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Inline: Story = {};

export const Display: Story = {
  args: {
    tex: "\\frac{\\partial T}{\\partial t} = -\\nabla \\cdot (\\mathbf{v} T) + Q",
    display: true,
  },
};

export const InvalidTex: Story = {
  name: "Error state",
  args: {
    tex: "\\frac{1}{",
  },
};
