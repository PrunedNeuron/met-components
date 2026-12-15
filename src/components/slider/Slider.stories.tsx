import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, waitFor } from "storybook/test";
import { atWidth, componentMeta, exampleStory } from "../docs/builder/stories";

/**
 * Slider stories.
 * Every story renders the real custom elements from a documentation
 * example (src/components/docs/descriptors/); the Controls panel edits the
 * <met slider> attributes and the Code panel shows the generated React.
 */
const meta = {
  ...componentMeta("slider"),
  title: "Components/Media/Slider",
} satisfies Meta;

export default meta;
type Story = StoryObj<typeof meta>;

export const Classic: Story = exampleStory("slider", "classic");
export const MathCaption: Story = exampleStory("slider", "math-caption");
export const AutoplayHero: Story = exampleStory("slider", "autoplay");
export const Gallery: Story = exampleStory("slider", "gallery");
export const Cards: Story = exampleStory("slider", "cards");
export const Thumbs: Story = exampleStory("slider", "thumbs");
export const Editorial: Story = exampleStory("slider", "editorial");
export const StartSlide: Story = exampleStory("slider", "start-slide");
/** The slider adapts to its container width (container queries), not the viewport. */
export const NarrowContainer: Story = exampleStory("slider", "classic", {
  decorators: [atWidth(360)],
});

/** The "Next slide" button advances the slider. */
export const ButtonNavigation: Story = exampleStory("slider", "classic", {
  play: async ({ canvasElement }) => {
    const slider = await waitFor(() => {
      const el = canvasElement.querySelector("met-slider");
      if (!el?.querySelector(".met-slider__nav--next"))
        throw new Error("not upgraded");
      return el;
    });
    slider.querySelector<HTMLElement>(".met-slider__nav--next")?.click();
    await waitFor(() =>
      expect(
        slider.querySelector("[data-active] .met-slide__title"),
      ).toHaveTextContent("Infrared composite"),
    );
  },
});
