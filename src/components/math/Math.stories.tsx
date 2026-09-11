import type { Meta, StoryObj } from "@storybook/react-vite";
// biome-ignore lint/suspicious/noShadowRestrictedNames: matches the public <met-math> tag, see Math.tsx's own comment.
import { Math } from "./Math";

const meta = {
  title: "Math",
  component: Math,
  tags: ["autodocs"],
  parameters: {
    docs: {
      description: {
        component:
          "Standalone LaTeX rendering, via MathJax v4 by default (KaTeX as " +
          "a build-time fallback, see `build.config.yaml`'s `math.font`).",
      },
    },
  },
  args: {
    tex: "E = mc^2",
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
