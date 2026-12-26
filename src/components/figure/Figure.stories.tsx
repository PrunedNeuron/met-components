import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, userEvent, waitFor } from "storybook/test";
import { componentMeta, exampleStory } from "../docs/builder/stories";

/**
 * Figure stories: each is a documentation example (descriptors/media.docs.ts)
 * rendered through the real `<met-figure>` element; the Controls panel
 * edits the figure's attributes and the Code panel shows the generated
 * React for the current values.
 */
const meta = {
  ...componentMeta("figure"),
  title: "Components/Media/Figure",
} satisfies Meta;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = exampleStory("figure", "default");
export const CardHover: Story = exampleStory("figure", "card-hover");
export const MathCaption: Story = exampleStory("figure", "math-caption");
export const BodyCaption: Story = exampleStory("figure", "body-caption");
export const Attribution: Story = exampleStory("figure", "attribution");
export const Floated: Story = exampleStory("figure", "float");
export const Badge: Story = exampleStory("figure", "badge");
export const Decorative: Story = exampleStory("figure", "decorative");
export const LegacyClickAction: Story = exampleStory(
  "figure",
  "deprecated-click-action",
);

/**
 * Opens the lightbox from the keyboard, then closes it with its close
 * button (a real Escape key press is covered by the browser tests -
 * synthetic key events cannot trigger a native dialog's cancel).
 */
export const LightboxKeyboard: Story = exampleStory("figure", "lightbox-zoom", {
  play: async ({ canvasElement }) => {
    const figure = await waitFor(() => {
      const el = canvasElement.querySelector("met-figure");
      if (!el?.shadowRoot?.querySelector("img"))
        throw new Error("figure not upgraded yet");
      return el;
    });
    const trigger =
      figure.shadowRoot?.querySelector<HTMLElement>(
        "button, [role='button'], a",
      ) ?? null;
    await expect(trigger).not.toBeNull();
    trigger?.focus();
    await userEvent.keyboard("{Enter}");
    await waitFor(() =>
      expect(figure.shadowRoot?.querySelector("dialog[open]")).not.toBeNull(),
    );
    const close = figure.shadowRoot?.querySelector<HTMLElement>(
      "[part~='lightbox-close']",
    );
    await expect(close).toBeTruthy();
    close?.click();
    await waitFor(
      () => expect(figure.shadowRoot?.querySelector("dialog[open]")).toBeNull(),
      { timeout: 3000 },
    );
  },
});

/**
 * An authored `width` is the size the image is shown at: the rendered box
 * is capped at it, never wider than its container, and keeps the file's
 * own aspect ratio (see "Image dimensions" in Images and performance).
 */
export const DisplayWidth: Story = exampleStory("figure", "card-hover", {
  name: "Authored display width",
  play: async ({ canvasElement }) => {
    const img = await waitFor(
      () => {
        const el = canvasElement
          .querySelector("met-figure")
          ?.shadowRoot?.querySelector<HTMLImageElement>("img.met-figure__img");
        if (!el?.complete || el.naturalWidth === 0)
          throw new Error("image not loaded yet");
        return el;
      },
      { timeout: 10000 },
    );
    const box = img.getBoundingClientRect();
    await expect(box.width).toBeLessThanOrEqual(480);
    await expect(box.width / box.height).toBeCloseTo(
      img.naturalWidth / img.naturalHeight,
      1,
    );
  },
});
