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
export const Production: Story = exampleStory("project-header", "production");
export const ProductionOnPhone: Story = exampleStory(
  "project-header",
  "production",
  { name: "Production at phone width", decorators: [atWidth(390)] },
);
export const Banner: Story = exampleStory("project-header", "banner");
export const CardWithChips: Story = exampleStory(
  "project-header",
  "card-chips",
);
export const Accent: Story = exampleStory("project-header", "accent");
export const Hero: Story = exampleStory("project-header", "hero");
export const HeroOnPhone: Story = exampleStory("project-header", "hero", {
  name: "Hero at phone width",
  decorators: [atWidth(390)],
});
export const Split: Story = exampleStory("project-header", "split");
export const SplitOnPhone: Story = exampleStory("project-header", "split", {
  name: "Split at phone width",
  decorators: [atWidth(390)],
});
export const Minimal: Story = exampleStory("project-header", "minimal");
