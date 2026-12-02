import type { Meta, StoryObj } from "@storybook/react-vite";
import { atWidth, componentMeta, exampleStory } from "../docs/builder/stories";

/**
 * FigureGrid stories - nested figures, the legacy images form and the gallery lightbox.
 * Every story renders the real custom elements from a documentation
 * example (src/components/docs/descriptors/); the Controls panel edits the
 * <met figure-grid> attributes and the Code panel shows the generated React.
 */
const meta = {
  ...componentMeta("figure-grid"),
  title: "Components/Media/Figure grid",
} satisfies Meta;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = exampleStory("figure-grid", "composed");
export const Gallery: Story = exampleStory("figure-grid", "gallery");
export const RowLayout: Story = exampleStory("figure-grid", "row");
export const LegacyImages: Story = exampleStory("figure-grid", "legacy-images");
export const EnsembleComparison: Story = exampleStory(
  "figure-grid",
  "ensemble",
);
export const NestedGrid: Story = exampleStory("figure-grid", "nested-grid");
export const Justified: Story = exampleStory("figure-grid", "justified");
/** Panels reflow to fewer columns in a narrow column. */
export const Narrow: Story = exampleStory("figure-grid", "gallery", {
  decorators: [atWidth(360)],
});

export const Masonry: Story = exampleStory("figure-grid", "masonry");
/** `layout="strip"` on a phone: swipe through, snapping to each image. */
export const PhoneStrip: Story = exampleStory("figure-grid", "strip", {
  decorators: [atWidth(375)],
});
/** A grid on a phone: a swipeable gallery with a pager (`responsive="scroll"`). */
export const PhoneGallery: Story = exampleStory(
  "figure-grid",
  "phone-gallery",
  {
    decorators: [atWidth(375)],
  },
);
