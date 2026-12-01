import type { Meta, StoryObj } from "@storybook/react-vite";
import { componentMeta, exampleStory } from "../docs/builder/stories";

/**
 * Xref stories.
 * Every story renders the real custom elements from a documentation
 * example (src/components/docs/descriptors/); the Controls panel edits the
 * <met xref> attributes and the Code panel shows the generated React.
 */
const meta = {
  ...componentMeta("xref"),
  title: "Components/Scientific/Xref",
} satisfies Meta;

export default meta;
type Story = StoryObj<typeof meta>;

export const FigureReference: Story = exampleStory("xref", "figure-ref");
export const CustomText: Story = exampleStory("xref", "custom-text");
export const SectionReference: Story = exampleStory("xref", "heading");
