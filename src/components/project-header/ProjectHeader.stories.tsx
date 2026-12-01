import type { Meta, StoryObj } from "@storybook/react-vite";
import { atWidth, componentMeta, exampleStory } from "../docs/builder/stories";

/**
 * Project header stories - rendered from the documentation examples
 * (src/components/docs/descriptors/layout.docs.ts). The phone-width
 * stories show the responsive behavior at 390px.
 */
const meta = {
  ...componentMeta("project-header"),
  title: "Components/Layout & content/Project header",
} satisfies Meta;

export default meta;
type Story = StoryObj<typeof meta>;

export const Header: Story = exampleStory("project-header", "header");
export const CenteredDivider: Story = exampleStory(
  "project-header",
  "centered-divider",
);
export const HeaderOnPhone: Story = exampleStory("project-header", "header", {
  name: "At phone width",
  decorators: [atWidth(390)],
});
