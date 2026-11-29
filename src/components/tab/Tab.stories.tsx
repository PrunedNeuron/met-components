import type { Meta, StoryObj } from "@storybook/react-vite";
import { componentMeta, exampleStory } from "../docs/builder/stories";

/**
 * Tab stories - a tab is shown inside its tabs container.
 * Every story renders the real custom elements from a documentation
 * example (src/components/docs/descriptors/); the Controls panel edits the
 * <met tab> attributes and the Code panel shows the generated React.
 */
const meta = {
  ...componentMeta("tab"),
  title: "Components/Layout & content/Tab",
} satisfies Meta;

export default meta;
type Story = StoryObj<typeof meta>;

export const InTabs: Story = exampleStory("tab", "in-tabs");
export const BadgeAndHint: Story = exampleStory("tab", "badge-hint");
export const IgnoredVsDisabled: Story = exampleStory(
  "tab",
  "ignored-vs-disabled",
);
