import type { Meta, StoryObj } from "@storybook/react-vite";
import { atWidth, componentMeta, exampleStory } from "../docs/builder/stories";

/**
 * Project body stories - rendered from the documentation examples
 * (src/components/docs/descriptors/layout.docs.ts). The phone-width
 * stories show the responsive behavior at 390px.
 */
const meta = {
  ...componentMeta("project-body"),
  title: "Components/Layout & content/Project body",
} satisfies Meta;

export default meta;
type Story = StoryObj<typeof meta>;

export const Justified: Story = exampleStory("project-body", "justified");
export const JustifiedOnPhone: Story = exampleStory(
  "project-body",
  "justified",
  {
    name: "At phone width",
    decorators: [atWidth(390)],
  },
);
export const ReadingMeasure: Story = exampleStory("project-body", "reading");
export const JustifyAll: Story = exampleStory("project-body", "justify-all");
