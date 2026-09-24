import type { Meta, StoryObj } from "@storybook/react-vite";
import { tabsContract } from "../../contracts/tabs.contract";
import { contractToArgTypes } from "../docs/contractToArgTypes";
import { RealElement, type RealElementSpec } from "../docs/RealElement";
import { Tabs, type TabsProps } from "./Tabs";

const CORSIPP_TABS: RealElementSpec[] = [
  {
    name: "tab",
    attrs: { id: "abstract", label: "Abstract" },
    html: `<h3 data-met-tab-fallback-heading>Abstract</h3>
<p>Snowfall plays an important role in the Earth's water cycle, yet the microphysical processes governing riming and aggregation remain poorly constrained by observations.</p>
<p>This project combines in-situ particle imaging with dual-polarization radar to close that gap over two full winter seasons.</p>`,
  },
  {
    name: "tab",
    attrs: { id: "final-report-2026", label: "Final Report 2026" },
    html: `<h3 data-met-tab-fallback-heading>Final Report 2026</h3>
<p>The project is dedicated to understanding riming processes in wintertime precipitation, combining field campaigns with statistical retrievals.</p>
<h4>Key findings</h4>
<ul>
<li>Riming efficiency correlates strongly with sub-cloud relative humidity.</li>
<li>Aggregate density estimates improved by 30% over the prior parameterization.</li>
</ul>`,
  },
  {
    name: "tab",
    attrs: { id: "2025", label: "2025" },
    html: `<h3 data-met-tab-fallback-heading>2025</h3>
<p>In the second project year, the collected dataset was analyzed statistically, with a focus on riming rate distributions across synoptic regimes.</p>`,
  },
  {
    name: "tab",
    attrs: { id: "2024", label: "2024" },
    html: `<h3 data-met-tab-fallback-heading>2024</h3>
<p>In the first project year, in-situ measurements were performed at the primary field site, alongside instrument calibration and validation.</p>`,
  },
];

/**
 * Every story below mounts the REAL, registered `<met-tabs>`/`<met-tab>`
 * custom elements via `RealElement` rather than the bare `Tabs` React
 * component - `<met-tabs>` reads its tabs from real light-DOM `<met-tab>`
 * children (`useTabsChildren.ts`), never from React props, so a plain
 * `<Tabs/>` with no light-DOM host has nothing to enhance, by construction
 * (see Carousel.stories.tsx's own identical reasoning/comment).
 */
function specFor(args: TabsProps, tabs: RealElementSpec[]): RealElementSpec {
  const attrs: Record<string, string> = {};
  if (args.label !== undefined) attrs.label = args.label;
  if (args.active !== undefined) attrs.active = args.active;
  if (args.activation !== undefined) attrs.activation = args.activation;
  if (args.variant !== undefined) attrs.variant = args.variant;
  if (args.orientation !== undefined) attrs.orientation = args.orientation;
  if (args.fit !== undefined) attrs.fit = args.fit;
  if (args.overflow !== undefined) attrs.overflow = args.overflow;
  if (args.scrollControls !== undefined) {
    attrs["scroll-controls"] = args.scrollControls;
  }
  if (args.density !== undefined) attrs.density = args.density;
  if (args.transition !== undefined) attrs.transition = args.transition;
  if (args.transitionDuration !== undefined) {
    attrs["transition-duration"] = String(args.transitionDuration);
  }
  if (args.syncUrl !== undefined) attrs["sync-url"] = String(args.syncUrl);
  if (args.history !== undefined) attrs.history = args.history;
  if (args.loop !== undefined) attrs.loop = String(args.loop);
  if (args.scrollActive !== undefined) {
    attrs["scroll-active"] = String(args.scrollActive);
  }
  return { name: "tabs", attrs, children: tabs };
}

const meta = {
  title: "Tabs",
  component: Tabs,
  parameters: {
    layout: "padded",
  },
  args: {
    label: "CORSIPP project reports",
  },
  argTypes: {
    ...contractToArgTypes(tabsContract),
    container: { table: { disable: true } },
  },
  render: (args) => <RealElement spec={specFor(args, CORSIPP_TABS)} />,
} satisfies Meta<typeof Tabs>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {};

const MONTHS = [
  "January",
  "February",
  "March",
  "April",
  "May",
  "June",
  "July",
  "August",
];

/**
 * Enough tabs, inside a deliberately narrow wrapper, to force horizontal
 * scrolling and the edge scroll controls (`scroll-controls="auto"`, the
 * default, shows them only once the strip genuinely overflows - TABS.md §7).
 */
export const NarrowOverflowing: Story = {
  name: "Narrow / overflowing",
  render: (args) => (
    <div style={{ width: 360 }}>
      <RealElement
        spec={specFor(
          args,
          Array.from({ length: 8 }, (_, i) => ({
            name: "tab",
            attrs: { id: `month-${i + 1}`, label: MONTHS[i] as string },
            html: `<h3 data-met-tab-fallback-heading>${MONTHS[i]}</h3><p>Report content for ${MONTHS[i]}.</p>`,
          })),
        )}
      />
    </div>
  ),
};

/**
 * Demonstrates TABS.md §7's long-label handling - a normal label stays on
 * one line, but an exceptionally long one wraps within a sensible max
 * width rather than being silently truncated or forced onto one line.
 */
export const LongLabels: Story = {
  name: "Long labels",
  render: (args) => (
    <RealElement
      spec={specFor(args, [
        {
          name: "tab",
          attrs: { id: "short", label: "A perfectly ordinary short label" },
          html: "<h3 data-met-tab-fallback-heading>Short</h3><p>Short label content.</p>",
        },
        {
          name: "tab",
          attrs: {
            id: "long",
            label:
              "An exceptionally long tab label that genuinely will not fit on one line at any reasonable width",
          },
          html: "<h3 data-met-tab-fallback-heading>Long</h3><p>Long label content.</p>",
        },
      ])}
    />
  ),
};

export const VariantUnderline: Story = {
  name: 'variant="underline"',
  args: { variant: "underline" },
};

export const VariantMinimal: Story = {
  name: 'variant="minimal"',
  args: { variant: "minimal" },
};

export const VariantPill: Story = {
  name: 'variant="pill"',
  args: { variant: "pill" },
};

export const VariantBordered: Story = {
  name: 'variant="bordered"',
  args: { variant: "bordered" },
};

/**
 * `variant="legacy"` - compatibility styling matching the previous
 * Bootswrapper/DokuWiki tab appearance, while still running through the
 * exact same tab engine (WAI-ARIA tablist, keyboard, URL sync, ...) as
 * every other variant.
 */
export const VariantLegacy: Story = {
  name: 'variant="legacy"',
  args: { variant: "legacy" },
};

/**
 * `variant="legacy"` + `overflow="wrap"` - reproduces the old wrapped
 * Bootstrap tab row at narrow widths, easy to compare against the plain
 * `overflow="scroll"` default above.
 */
export const VariantLegacyWrap: Story = {
  name: 'variant="legacy", overflow="wrap" (narrow)',
  args: { variant: "legacy", overflow: "wrap" },
  render: (args) => (
    <div style={{ width: 360 }}>
      <RealElement spec={specFor(args, CORSIPP_TABS)} />
    </div>
  ),
};

/**
 * `orientation="vertical"` - a side tab column beside the panel content,
 * for a settings-panel/reference-sidebar layout. Cross-tab arrow
 * navigation uses Up/Down here, not Left/Right (TABS.md's own vertical-
 * orientation guidance, matching the WAI-ARIA Tabs pattern).
 */
export const Vertical: Story = {
  name: "Vertical orientation",
  args: { orientation: "vertical" },
};

export const VerticalUnderline: Story = {
  name: "Vertical orientation, underline variant",
  args: { orientation: "vertical", variant: "underline" },
};

/**
 * A vertical tab column scrolls its OWN axis (block/height) once it
 * genuinely overflows an explicit height constraint - unlike the
 * horizontal case, this needs a real `height` from the surrounding page
 * (a vertical list has no natural "available height" the way a
 * horizontal strip has an available width from ordinary block layout).
 */
export const VerticalOverflowing: Story = {
  name: "Vertical orientation, overflowing (constrained height)",
  args: { orientation: "vertical" },
  render: (args) => (
    // `<met-tabs>` itself needs an explicit height for its vertical tab
    // column to ever have something to overflow/scroll against - see
    // Tabs.mdx's own note on this.
    <div style={{ maxWidth: 500 }}>
      <RealElement
        spec={specFor(
          args,
          Array.from({ length: 10 }, (_, i) => ({
            name: "tab",
            attrs: {
              id: `month-${i + 1}`,
              label: MONTHS[i % MONTHS.length] as string,
            },
            html: `<h3 data-met-tab-fallback-heading>${MONTHS[i % MONTHS.length]} ${i}</h3><p>Report content.</p>`,
          })),
        )}
        style={{ height: "220px" }}
      />
    </div>
  ),
};

/**
 * `activation="manual"` - arrow keys move focus only; the focused tab
 * activates on `Enter`/`Space` (TABS.md §6). Paired with `transition="none"`
 * so a reviewer stepping through focus states isn't distracted by motion.
 */
export const ManualActivation: Story = {
  name: "Manual activation / no motion",
  args: { activation: "manual", transition: "none" },
};

export const DisabledTab: Story = {
  name: "Disabled tab",
  render: (args) => (
    <RealElement
      spec={specFor(args, [
        CORSIPP_TABS[0] as RealElementSpec,
        CORSIPP_TABS[1] as RealElementSpec,
        {
          name: "tab",
          attrs: { id: "2025", label: "2025", disabled: "" },
          html: "<h3 data-met-tab-fallback-heading>2025</h3><p>Not yet available.</p>",
        },
        CORSIPP_TABS[3] as RealElementSpec,
      ])}
    />
  ),
};
