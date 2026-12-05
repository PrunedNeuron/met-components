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
/** `clickable`: one stretched link over the whole card; section links stay separate. */
export const Clickable: Story = exampleStory("card", "clickable");
/** `badge`: a corner label that takes no layout space. */
export const Badge: Story = exampleStory("card", "badge");
/** `media-position="overlay"` / `"background"`, and the fallback without an image. */
export const Overlay: Story = exampleStory("card", "overlay");
/** `layout="horizontal"` / `"auto"` with `media-position` and `media-width`. */
export const Horizontal: Story = exampleStory("card", "horizontal");
/** Card attribute > preset > grid `card-defaults`. */
export const Precedence: Story = exampleStory("card", "precedence");
/** Delimited LaTeX inside card sections. */
export const MathInCard: Story = exampleStory("card", "math-in-card");
