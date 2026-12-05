import type { Meta, StoryObj } from "@storybook/react-vite";
import { atWidth, componentMeta, exampleStory } from "../docs/builder/stories";

/**
 * CardGrid stories, including the SPP 2115 research stays and RealPEP case studies.
 * Every story renders the real custom elements from a documentation
 * example (src/components/docs/descriptors/); the Controls panel edits the
 * <met card-grid> attributes and the Code panel shows the generated React.
 */
const meta = {
  ...componentMeta("card-grid"),
  title: "Components/Layout & content/Card grid",
} satisfies Meta;

export default meta;
type Story = StoryObj<typeof meta>;

export const ResearchStays: Story = exampleStory("card-grid", "research-stays");
export const ProjectOverview: Story = exampleStory("card-grid", "realpep");
export const TwoCards: Story = exampleStory("card-grid", "quick-start");
export const ColumnsCap: Story = exampleStory("card-grid", "columns-cap");
export const Narrow: Story = exampleStory("card-grid", "research-stays", {
  decorators: [atWidth(390)],
});
/** `layout="editorial"`: the first card spans two columns when there is room. */
export const Editorial: Story = exampleStory("card-grid", "layout-editorial");
export const EditorialNarrow: Story = exampleStory(
  "card-grid",
  "layout-editorial",
  { decorators: [atWidth(390)] },
);
/** `layout="list"` with `layout="auto"` cards from `card-defaults`. */
export const List: Story = exampleStory("card-grid", "layout-list");
export const ListNarrow: Story = exampleStory("card-grid", "layout-list", {
  decorators: [atWidth(390)],
});
/** `span` on cards, clamped to the columns the grid has. */
export const Span: Story = exampleStory("card-grid", "span");
export const SpanNarrow: Story = exampleStory("card-grid", "span", {
  decorators: [atWidth(390)],
});
/** `max-card-width`: columns stop growing and are centred. */
export const MaxCardWidth: Story = exampleStory("card-grid", "max-card-width");
/** Shared rows (subgrid) next to a card with its own layout. */
export const MixedLayoutModes: Story = exampleStory("card-grid", "mixed-modes");
