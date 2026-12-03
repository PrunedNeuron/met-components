import type { Meta, StoryObj } from "@storybook/react-vite";
import { atWidth, componentMeta, exampleStory } from "../docs/builder/stories";

const meta = {
  ...componentMeta("section"),
  title: "Components/Layout & content/Page section",
} satisfies Meta;

export default meta;
type Story = StoryObj<typeof meta>;

export const Objectives: Story = exampleStory("section", "objectives");
export const NestedSection: Story = exampleStory("section", "subsection");
export const WideCentered: Story = exampleStory("section", "wide-centered");
export const ObjectivesAtMobile393: Story = exampleStory(
  "section",
  "objectives",
  {
    name: "Objectives at 393px",
    decorators: [atWidth(393)],
  },
);
export const OverviewCard: Story = exampleStory("section", "card");
export const OverviewCardAtMobile390: Story = exampleStory("section", "card", {
  name: "Overview card at 390px",
  decorators: [atWidth(390)],
});
