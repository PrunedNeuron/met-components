import type { Meta, StoryObj } from "@storybook/react-vite";
import { componentMeta, exampleStory } from "../docs/builder/stories";

/**
 * CardSection stories - sections are shown in a card.
 * Every story renders the real custom elements from a documentation
 * example (src/components/docs/descriptors/); the Controls panel edits the
 * <met card-section> attributes and the Code panel shows the generated React.
 */
const meta = {
  ...componentMeta("card-section"),
  title: "Components/Layout & content/Card section",
} satisfies Meta;

export default meta;
type Story = StoryObj<typeof meta>;

export const Variants: Story = exampleStory("card-section", "variants");
export const RightAlignedLabels: Story = exampleStory(
  "card-section",
  "label-right",
);
/** `tags`, `stats`, `quote` and `actions`. */
export const ContentVariants: Story = exampleStory(
  "card-section",
  "content-variants",
);
