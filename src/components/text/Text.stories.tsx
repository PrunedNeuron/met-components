import type { Meta, StoryObj } from "@storybook/react-vite";
import { componentMeta, exampleStory } from "../docs/builder/stories";

/**
 * Text stories.
 * Every story renders the real custom elements from a documentation
 * example (src/components/docs/descriptors/); the Controls panel edits the
 * <met text> attributes and the Code panel shows the generated React.
 */
const meta = {
  ...componentMeta("text"),
  title: "Components/Layout & content/Text",
} satisfies Meta;

export default meta;
type Story = StoryObj<typeof meta>;

export const Justified: Story = exampleStory("text", "justified");
export const CenteredBalanced: Story = exampleStory("text", "centered");
export const UpperCase: Story = exampleStory("text", "uppercase");
export const TitleCase: Story = exampleStory("text", "title-case");
