import type { Meta, StoryObj } from "@storybook/react-vite";
import { componentMeta, exampleStory } from "../docs/builder/stories";

/**
 * CarouselSlide stories - a slide is only meaningful inside a carousel, so it is shown in one.
 * Every story renders the real custom elements from a documentation
 * example (src/components/docs/descriptors/); the Controls panel edits the
 * <met carousel-slide> attributes and the Code panel shows the generated React.
 */
const meta = {
  ...componentMeta("carousel-slide"),
  title: "Components/Media/Carousel slide",
} satisfies Meta;

export default meta;
type Story = StoryObj<typeof meta>;

export const InCarousel: Story = exampleStory("carousel-slide", "in-carousel");
