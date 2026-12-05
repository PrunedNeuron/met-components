import type { Meta, StoryObj } from "@storybook/react-vite";
import { componentMeta, exampleStory } from "../docs/builder/stories";

/**
 * Slide stories - a slide is only meaningful inside a slider, so it is shown in one.
 * Every story renders the real custom elements from a documentation
 * example (src/components/docs/descriptors/); the Controls panel edits the
 * <met slide> attributes and the Code panel shows the generated React.
 */
const meta = {
  ...componentMeta("slide"),
  title: "Components/Media/Slide",
} satisfies Meta;

export default meta;
type Story = StoryObj<typeof meta>;

export const InSlider: Story = exampleStory("slide", "in-slider");
