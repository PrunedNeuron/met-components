import type { Meta, StoryObj } from "@storybook/react-vite";
import { atWidth, componentMeta, exampleStory } from "../docs/builder/stories";

/**
 * Project references stories - rendered from the documentation examples
 * (src/components/docs/descriptors/layout.docs.ts). The phone-width
 * stories show the responsive behavior at 390px.
 */
const meta = {
  ...componentMeta("project-references"),
  title: "Components/Layout & content/Project references",
} satisfies Meta;

export default meta;
type Story = StoryObj<typeof meta>;

export const PlainList: Story = exampleStory("project-references", "list");
export const Bibliography: Story = exampleStory(
  "project-references",
  "bibliography",
);
export const ListOnPhone: Story = exampleStory("project-references", "list", {
  name: "At phone width",
  decorators: [atWidth(390)],
});
export const Comfortable: Story = exampleStory(
  "project-references",
  "comfortable",
);
