import type { Meta, StoryObj } from "@storybook/react-vite";
import { componentMeta, exampleStory } from "../docs/builder/stories";

/**
 * Bibliography stories.
 * Every story renders the real custom elements from a documentation
 * example (src/components/docs/descriptors/); the Controls panel edits the
 * <met bibliography> attributes and the Code panel shows the generated React.
 */
const meta = {
  ...componentMeta("bibliography"),
  title: "Components/Scientific/Bibliography",
} satisfies Meta;

export default meta;
type Story = StoryObj<typeof meta>;

export const InContext: Story = exampleStory("bibliography", "page");
export const SoftComfortable: Story = exampleStory("bibliography", "soft");
export const PreviewsDisabled: Story = exampleStory(
  "bibliography",
  "no-previews",
);
export const FormattingControls: Story = exampleStory(
  "bibliography",
  "formatting-controls",
);
export const Legacy: Story = exampleStory("bibliography", "legacy");
export const AllVariants: Story = exampleStory("bibliography", "gallery");
export const LegacyTuned: Story = exampleStory("bibliography", "legacy-tuned");
export const SoftRadius: Story = exampleStory("bibliography", "soft-radius");
export const Cards: Story = exampleStory("bibliography", "cards");
export const NumberedTwoColumns: Story = exampleStory(
  "bibliography",
  "numbered-list",
);
export const Profiles: Story = exampleStory("bibliography", "profile");
export const ListIngestion: Story = exampleStory(
  "bibliography",
  "list-ingestion",
);
