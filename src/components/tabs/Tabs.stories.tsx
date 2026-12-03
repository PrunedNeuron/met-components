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

// ---- Modern variants and strip options ----
export const Segmented: Story = exampleStory("tabs", "segmented");
/** The segmented track at phone width: it scrolls rather than wrapping. */
export const SegmentedAtMobile360: Story = exampleStory("tabs", "segmented", {
  name: "Segmented control at 360px",
  decorators: [atWidth(360)],
});
export const Enclosed: Story = exampleStory("tabs", "enclosed");
export const SolidWithAccent: Story = exampleStory("tabs", "solid-accent");
export const OverlineNoDivider: Story = exampleStory("tabs", "overline");
export const Glass: Story = exampleStory("tabs", "glass");
export const BadgesAndHints: Story = exampleStory("tabs", "badges");
export const StickyNavigation: Story = exampleStory("tabs", "sticky");
export const StickyOnPhone: Story = exampleStory("tabs", "sticky", {
  name: "Sticky at phone width (slides away on scroll-down)",
  decorators: [atWidth(390)],
});
export const NotSticky: Story = exampleStory("tabs", "sticky-none");
export const OverflowMenu: Story = exampleStory("tabs", "overflow-menu");
export const OverflowMenuOnPhone: Story = exampleStory(
  "tabs",
  "overflow-menu",
  { name: "More menu at phone width", decorators: [atWidth(390)] },
);
export const Icons: Story = exampleStory("tabs", "icons");
export const TransitionBlur: Story = exampleStory("tabs", "transition-blur");

/** A badge is part of the tab's accessible name; a hint is its description. */
export const BadgeAccessibleName: Story = exampleStory("tabs", "badges", {
  name: "Badge in the accessible name",
  play: async ({ canvasElement }) => {
    const tabs = await waitFor(() => {
      const el = canvasElement.querySelector("met-tabs");
      if (!el?.shadowRoot?.querySelector("[role='tab']"))
        throw new Error("not upgraded");
      return el;
    });
    const first = tabs.shadowRoot?.querySelector<HTMLElement>("[role='tab']");
    await expect(first?.textContent).toBe("Papers12");
    await expect(first?.getAttribute("aria-description")).toBe(
      "Peer-reviewed journal articles",
    );
  },
});

/** The default slide follows the direction of travel: forward, then back. */
export const DirectionalSlide: Story = exampleStory("tabs", "segmented", {
  name: "Directional slide",
  play: async ({ canvasElement }) => {
    const tabs = await waitFor(() => {
      const el = canvasElement.querySelector("met-tabs");
      if (!el?.shadowRoot?.querySelector("[role='tab']"))
        throw new Error("not upgraded");
      return el;
    });
    const wrapper = () =>
      tabs.shadowRoot?.querySelector(".met-tabs__wrapper") ?? null;
    const buttons = () =>
      Array.from(
        tabs.shadowRoot?.querySelectorAll<HTMLElement>("[role='tab']") ?? [],
      );
    await userEvent.click(buttons()[2] as HTMLElement);
    await waitFor(() =>
      expect(wrapper()?.getAttribute("data-direction")).toBe("forward"),
    );
    await userEvent.click(buttons()[0] as HTMLElement);
    await waitFor(() =>
      expect(wrapper()?.getAttribute("data-direction")).toBe("backward"),
    );
  },
});
