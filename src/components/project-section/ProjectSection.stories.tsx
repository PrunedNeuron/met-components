import type { Meta, StoryObj } from "@storybook/react-vite";
import { atWidth, componentMeta, exampleStory } from "../docs/builder/stories";

/**
 * Project section stories - rendered from the documentation examples
 * (src/components/docs/descriptors/layout.docs.ts). The phone-width
 * stories show the responsive behavior at 390px.
 */
const meta = {
  ...componentMeta("project-section"),
  title: "Components/Layout & content/Project section",
} satisfies Meta;

export default meta;
type Story = StoryObj<typeof meta>;

export const Prose: Story = exampleStory("project-section", "prose");
export const SummaryCard: Story = exampleStory(
  "project-section",
  "summary-card",
);
export const SummaryCardOnPhone: Story = exampleStory(
  "project-section",
  "summary-card",
  { name: "Summary card at phone width", decorators: [atWidth(390)] },
);
export const References: Story = exampleStory("project-section", "references");
export const CollapsibleReferences: Story = exampleStory(
  "project-section",
  "collapsible-references",
);
export const Notes: Story = exampleStory("project-section", "notes-subtle");
export const Aside: Story = exampleStory("project-section", "aside-rule");
export const Appendix: Story = exampleStory("project-section", "appendix");
