import type { Meta, StoryObj } from "@storybook/react-vite";
import { atWidth, componentMeta, exampleStory } from "../docs/builder/stories";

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
export const JustifiedPrettyByDefault: Story = exampleStory(
  "text",
  "justify-pretty",
);
export const EyebrowAndDisplay: Story = exampleStory("text", "eyebrow-display");
export const Lead: Story = exampleStory("text", "lead");
export const SubtitleAndCaption: Story = exampleStory(
  "text",
  "subtitle-caption",
);
export const Quote: Story = exampleStory("text", "quote");
export const DropCap: Story = exampleStory("text", "dropcap");
export const TwoColumns: Story = exampleStory("text", "columns");
/** At phone width the two columns collapse to one (each needs 18rem). */
export const TwoColumnsAtMobile360: Story = exampleStory("text", "columns", {
  name: "Two-column prose at 360px",
  decorators: [atWidth(360)],
});
export const LineClamp: Story = exampleStory("text", "lines");
export const TypographyControls: Story = exampleStory("text", "typography");
export const TabularFiguresAndSmallCaps: Story = exampleStory(
  "text",
  "numeric",
);
