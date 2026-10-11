import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, waitFor } from "storybook/test";
import { atWidth, componentMeta, exampleStory } from "../docs/builder/stories";

/**
 * Carousel stories.
 * Every story renders the real custom elements from a documentation
 * example (src/components/docs/descriptors/); the Controls panel edits the
 * <met carousel> attributes and the Code panel shows the generated React.
 */
const meta = {
  ...componentMeta("carousel"),
  title: "Components/Media/Carousel",
} satisfies Meta;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = exampleStory("carousel", "highlights");
export const Autoplay: Story = exampleStory("carousel", "autoplay");
export const SingleSlide: Story = exampleStory("carousel", "single");
export const AttributeCaptions: Story = exampleStory(
  "carousel",
  "attribute-captions",
);
/** The carousel adapts to its container width (container queries), not the viewport. */
export const NarrowContainer: Story = exampleStory("carousel", "highlights", {
  decorators: [atWidth(360)],
});

/** The "Next slide" button advances the carousel. */
export const KeyboardNavigation: Story = exampleStory(
  "carousel",
  "highlights",
  {
    play: async ({ canvasElement }) => {
      const carousel = await waitFor(() => {
        const el = canvasElement.querySelector("met-carousel");
        if (!el?.shadowRoot?.querySelector("[part='viewport'], .swiper"))
          throw new Error("not upgraded");
        return el;
      });
      const next = carousel.shadowRoot?.querySelector<HTMLElement>(
        "button[aria-label*='ext' i]",
      );
      await expect(next).toBeTruthy();
      next?.click();
      await waitFor(() =>
        expect(carousel.shadowRoot?.textContent).toContain(
          "Infrared composite",
        ),
      );
    },
  },
);
