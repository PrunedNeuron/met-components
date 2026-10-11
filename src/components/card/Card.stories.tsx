import type { Meta, StoryObj } from "@storybook/react-vite";
import { componentMeta, exampleStory } from "../docs/builder/stories";

/**
 * Card stories - cards are shown in a card grid.
 * Every story renders the real custom elements from a documentation
 * example (src/components/docs/descriptors/); the Controls panel edits the
 * <met card> attributes and the Code panel shows the generated React.
 */
const meta = {
  ...componentMeta("card"),
  title: "Components/Layout & content/Card",
} satisfies Meta;

export default meta;
type Story = StoryObj<typeof meta>;

export const InGrid: Story = exampleStory("card", "in-grid");
export const WithoutImage: Story = exampleStory("card", "flush-no-image");
/** An unreachable image is reported in place; the text stays usable. */
export const ImageLoadError: Story = exampleStory("card", "image-error");
