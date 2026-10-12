import type { Meta, StoryObj } from "@storybook/react-vite";
import { componentMeta, exampleStory } from "../docs/builder/stories";

/**
 * Math stories.
 * Every story renders the real custom elements from a documentation
 * example (src/components/docs/descriptors/); the Controls panel edits the
 * <met math> attributes and the Code panel shows the generated React.
 */
const meta = {
  ...componentMeta("math"),
  title: "Components/Scientific/Math",
} satisfies Meta;

export default meta;
type Story = StoryObj<typeof meta>;

export const Inline: Story = exampleStory("math", "inline");
export const Display: Story = exampleStory("math", "display");
/** Invalid LaTeX degrades to readable source instead of breaking the page. */
export const InvalidTex: Story = exampleStory("math", "invalid");
export const Hydrostatic: Story = exampleStory("math", "hydrostatic");
export const Piecewise: Story = exampleStory("math", "cases");
