import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, userEvent, waitFor } from "storybook/test";
import { atWidth, componentMeta, exampleStory } from "../docs/builder/stories";

/**
 * Tabs stories.
 * Every story renders the real custom elements from a documentation
 * example (src/components/docs/descriptors/); the Controls panel edits the
 * <met tabs> attributes and the Code panel shows the generated React.
 */
const meta = {
  ...componentMeta("tabs"),
  title: "Components/Layout & content/Tabs",
} satisfies Meta;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = exampleStory("tabs", "corsipp");
export const UnderlineFilled: Story = exampleStory("tabs", "underline");
export const VerticalManual: Story = exampleStory("tabs", "vertical");
export const DisabledTab: Story = exampleStory("tabs", "disabled");
export const ComponentsInPanels: Story = exampleStory("tabs", "rich-panels");
export const WrapOverflow: Story = exampleStory("tabs", "overflow-wrap");
/** Too many tabs for the width: the strip scrolls and shows edge controls. */
export const NarrowOverflowing: Story = exampleStory("tabs", "overflow-wrap", {
  args: { overflow: undefined },
  decorators: [atWidth(360)],
});

/** Arrow keys move between tabs and activate them (automatic activation). */
export const KeyboardSwitching: Story = exampleStory("tabs", "corsipp", {
  play: async ({ canvasElement }) => {
    const tabs = await waitFor(() => {
      const el = canvasElement.querySelector("met-tabs");
      if (!el?.shadowRoot?.querySelector("[role='tab']"))
        throw new Error("not upgraded");
      return el;
    });
    const buttons = () =>
      Array.from(
        tabs.shadowRoot?.querySelectorAll<HTMLElement>("[role='tab']") ?? [],
      );
    buttons()[0]?.focus();
    await userEvent.keyboard("{ArrowRight}");
    await waitFor(() =>
      expect(buttons()[1]?.getAttribute("aria-selected")).toBe("true"),
    );
    const panel = canvasElement.querySelector<HTMLElement>(
      "met-tab#final-report-2026",
    );
    await expect(panel?.hidden).toBe(false);
  },
});
