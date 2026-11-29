import type { Meta, StoryObj } from "@storybook/react-vite";
import { atWidth, componentMeta, exampleStory } from "../docs/builder/stories";

/**
 * Project stories, including the CORSIPP article prototype at real page widths.
 * Every story renders the real custom elements from a documentation
 * example (src/components/docs/descriptors/); the Controls panel edits the
 * <met project> attributes and the Code panel shows the generated React.
 */
const meta = {
  ...componentMeta("project"),
  title: "Components/Layout & content/Project",
} satisfies Meta;

export default meta;
type Story = StoryObj<typeof meta>;

export const ArticlePrototype: Story = exampleStory("project", "article");
export const Box: Story = exampleStory("project", "box");
export const Plain: Story = exampleStory("project", "plain");
export const CustomMaxWidth: Story = exampleStory("project", "custom-width");
/** The shell responds to its container (container queries): the same page at four widths. */
export const AtDesktop1440: Story = exampleStory("project", "article", {
  decorators: [atWidth(1440)],
});
export const AtTablet768: Story = exampleStory("project", "article", {
  decorators: [atWidth(768)],
});
export const AtMobile430: Story = exampleStory("project", "article", {
  decorators: [atWidth(430)],
});
export const AtMobile393: Story = exampleStory("project", "article", {
  decorators: [atWidth(393)],
});

// ---- Layouts, variants and unit-aware max-width ----
export const HeroLayout: Story = exampleStory("project", "hero");
export const SplitLayout: Story = exampleStory("project", "split");
/** Below ~44rem of card width the split title stacks above the content. */
export const SplitLayoutAtMobile393: Story = exampleStory("project", "split", {
  name: "Split layout at 393px",
  decorators: [atWidth(393)],
});
export const HeroLayoutAtMobile393: Story = exampleStory("project", "hero", {
  name: "Hero layout at 393px",
  decorators: [atWidth(393)],
});
export const CenteredLayout: Story = exampleStory("project", "centered");
export const StackLayout: Story = exampleStory("project", "stack");
export const GlassVariant: Story = exampleStory("project", "glass");
export const MaxWidthWithUnits: Story = exampleStory(
  "project",
  "percent-width",
);
