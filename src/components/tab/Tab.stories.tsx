import type { Meta, StoryObj } from "@storybook/react-vite";
import { tabContract } from "../../contracts/tab.contract";
import { contractToArgTypes } from "../docs/contractToArgTypes";
import { RealElement, type RealElementSpec } from "../docs/RealElement";
import type { TabProps } from "./Tab";

/**
 * `<met-tab>` has deliberately no React component (see `Tab.tsx`'s own
 * header comment) - it registers only via `defineMetLightElement.ts`,
 * with no shadow root and no render step at all, so there is no
 * `component:` to reference here (unlike every other page's `meta`,
 * including `CarouselSlide`'s, which at least renders `null`). Standalone
 * (not nested inside a real `<met-tabs>`), a `<met-tab>` has no chrome of
 * its own to show - it upgrades to expose typed `label`/`disabled`
 * accessor properties, but its light-DOM content renders exactly as
 * authored either way. See the `Tabs` page for every functional
 * demonstration of tabs actually switching.
 */
const meta = {
  title: "Tab",
  args: {
    id: "abstract",
    label: "Abstract",
  },
  argTypes: contractToArgTypes(tabContract),
  render: (args) => {
    const attrs: Record<string, string> = { id: args.id, label: args.label };
    if (args.disabled) attrs.disabled = "";
    const spec: RealElementSpec = {
      name: "tab",
      attrs,
      html: `<h3 data-met-tab-fallback-heading>${args.label}</h3><p>A tab's light-DOM content, authored exactly as it would be inside a real &lt;met-tabs&gt;.</p>`,
    };
    return <RealElement spec={spec} />;
  },
} satisfies Meta<TabProps>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {};

export const Disabled: Story = {
  args: { disabled: true },
};
