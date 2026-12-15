import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, waitFor } from "storybook/test";
import { componentMeta, exampleStory } from "../docs/builder/stories";

/**
 * Cite stories - citations in a realistic page with its bibliography.
 * Every story renders the real custom elements from a documentation
 * example (src/components/docs/descriptors/); the Controls panel edits the
 * <met cite> attributes and the Code panel shows the generated React.
 */
const meta = {
  ...componentMeta("cite"),
  title: "Components/Scientific/Cite",
} satisfies Meta;

export default meta;
type Story = StoryObj<typeof meta>;

export const InContext: Story = exampleStory("cite", "page");
export const MathPreview: Story = exampleStory("cite", "math-preview");
export const Modes: Story = exampleStory("cite", "modes");
export const MultipleReferences: Story = exampleStory("cite", "multiple");
export const Locators: Story = exampleStory("cite", "locators");
export const Numeric: Story = exampleStory("cite", "numeric");

/** Focusing a citation opens its preview of the reference. */
export const PreviewOpen: Story = exampleStory("cite", "quick-start", {
  play: async ({ canvasElement }) => {
    const cite = await waitFor(() => {
      const el = canvasElement.querySelector("met-cite");
      const link = el?.shadowRoot?.querySelector<HTMLElement>("a");
      if (!link) throw new Error("not upgraded");
      return { el, link };
    });
    cite.link.focus();
    await waitFor(() =>
      expect(
        cite.el?.shadowRoot?.querySelector("[part='preview']"),
      ).toBeTruthy(),
    );
  },
});
