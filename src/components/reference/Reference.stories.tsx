import type { Meta, StoryObj } from "@storybook/react-vite";
import { componentMeta, exampleStory } from "../docs/builder/stories";

/**
 * Reference stories - an entry is shown inside its bibliography.
 * Every story renders the real custom elements from a documentation
 * example (src/components/docs/descriptors/); the Controls panel edits the
 * <met reference> attributes and the Code panel shows the generated React.
 */
const meta = {
  ...componentMeta("reference"),
  title: "Components/Scientific/Reference entry",
} satisfies Meta;

export default meta;
type Story = StoryObj<typeof meta>;

export const InBibliography: Story = exampleStory(
  "reference",
  "in-bibliography",
);
export const MetadataOnly: Story = exampleStory("reference", "metadata-only");
export const GeneratedOverride: Story = exampleStory(
  "reference",
  "generated-override",
);
export const EventThesisDataset: Story = exampleStory(
  "reference",
  "event-thesis-dataset",
);
