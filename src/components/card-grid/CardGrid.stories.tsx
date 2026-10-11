import type { Meta, StoryObj } from "@storybook/react-vite";
import { atWidth, componentMeta, exampleStory } from "../docs/builder/stories";

/**
 * CardGrid stories, including the SPP 2115 research stays and RealPEP case studies.
 * Every story renders the real custom elements from a documentation
 * example (src/components/docs/descriptors/); the Controls panel edits the
 * <met card-grid> attributes and the Code panel shows the generated React.
 */
const meta = {
  ...componentMeta("card-grid"),
  title: "Components/Layout & content/Card grid",
} satisfies Meta;

export default meta;
type Story = StoryObj<typeof meta>;

export const ResearchStays: Story = exampleStory("card-grid", "research-stays");
export const ProjectOverview: Story = exampleStory("card-grid", "realpep");
export const TwoCards: Story = exampleStory("card-grid", "quick-start");
export const ColumnsCap: Story = exampleStory("card-grid", "columns-cap");
export const Narrow: Story = exampleStory("card-grid", "research-stays", {
  decorators: [atWidth(390)],
});
