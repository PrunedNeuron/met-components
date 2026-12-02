import type { Meta, StoryObj } from "@storybook/react-vite";
import { atWidth, componentMeta, exampleStory } from "../docs/builder/stories";

/**
 * Table stories - composed scientific tables, variants and the legacy DokuWiki syntax.
 * Every story renders the real custom elements from a documentation
 * example (src/components/docs/descriptors/); the Controls panel edits the
 * <met table> attributes and the Code panel shows the generated React.
 */
const meta = {
  ...componentMeta("table"),
  title: "Components/Layout & content/Table",
} satisfies Meta;

export default meta;
type Story = StoryObj<typeof meta>;

export const ScientificP4: Story = exampleStory("table", "scientific");
export const Simple: Story = exampleStory("table", "simple");
export const Spans: Story = exampleStory("table", "spans");
export const Footer: Story = exampleStory("table", "footer");
export const StyledCells: Story = exampleStory("table", "styled-cells");
export const RichText: Story = exampleStory("table", "rich-text");
export const ColumnGroups: Story = exampleStory("table", "groups");
export const GroupColors: Story = exampleStory("table", "group-colors");
export const LongLabels: Story = exampleStory("table", "long-labels");
export const Academic: Story = exampleStory("table", "variant-academic");
export const Matrix: Story = exampleStory("table", "variant-matrix");
export const Contrast: Story = exampleStory("table", "variant-contrast");
export const LegacySyntax: Story = exampleStory("table", "legacy-syntax");
/** Wide tables scroll inside their frame on narrow screens, with edge shadows. */
export const NarrowScroll: Story = exampleStory("table", "scientific", {
  decorators: [atWidth(390)],
});

export const Outline: Story = exampleStory("table", "variant-outline");
export const Minimal: Story = exampleStory("table", "variant-minimal");
export const Quiet: Story = exampleStory("table", "variant-quiet");
export const Described: Story = exampleStory("table", "described");
export const Sticky: Story = exampleStory("table", "sticky", {
  decorators: [atWidth(560)],
});
/** `responsive="auto"` (default): a simple table stacks on a phone. */
export const PhoneStack: Story = exampleStory("table", "responsive-stack", {
  decorators: [atWidth(375)],
});
export const PhoneCards: Story = exampleStory("table", "responsive-cards", {
  decorators: [atWidth(375)],
});
export const PhonePriority: Story = exampleStory(
  "table",
  "responsive-priority",
  { decorators: [atWidth(375)] },
);
/** A grouped table keeps scrolling under `auto`. */
export const PhoneGrouped: Story = exampleStory("table", "scientific", {
  decorators: [atWidth(375)],
});
