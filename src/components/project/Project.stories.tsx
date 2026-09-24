import type { Meta, StoryObj } from "@storybook/react-vite";
import { projectContract } from "../../contracts/project.contract";
import { contractToArgTypes } from "../docs/contractToArgTypes";
import { RealElement, type RealElementSpec } from "../docs/RealElement";
import type { ProjectProps } from "./Project";

const PROTOTYPE_BODY = `
<h1>Characterization of orography-influenced riming and secondary ice production (CORSIPP)</h1>
<p><strong>Project based at:</strong> University of Leipzig</p>
<p><strong>Project team:</strong> Anton Kötsche, Isabelle Steinke, Veronika Ettrichrätz, Heike Kalesse-Los, Maximilian Maahn</p>
<met-tabs label="CORSIPP sections">
  <met-tab id="abstract" label="Abstract">
    <h3 data-met-tab-fallback-heading>Abstract</h3>
    <met-text justify wrap="pretty">
      <p>In the second year of CORSIPP the dataset was analyzed statistically to understand KDP signatures in snowfall, and the statistical analysis was complemented by in-depth case studies selected for detailed process analysis. Results of this research are published in Kötsche et al. (2025).</p>
    </met-text>
  </met-tab>
  <met-tab id="2025" label="2025">
    <h3 data-met-tab-fallback-heading>2025</h3>
    <p>Polarimetric radars provide variables like the specific differential phase (KDP) to detect fingerprints of dendritic growth in the dendritic growth layer (DGL) and secondary ice production, both critical for precipitation formation.</p>
  </met-tab>
</met-tabs>
`;

/**
 * `<met-project>` has deliberately no React component and no Shadow DOM
 * at all (see `Project.tsx`'s own header comment) - it registers only
 * through a small bespoke element (`Project.element.ts`), so there is no
 * `component:` to reference here, the same as `Tab`/`Text`'s own
 * Storybook pages. Every story mounts the real, registered custom
 * element tree (`RealElement`) so the actual `project.css` rules apply,
 * exactly as a real DokuWiki page would render them.
 */
const meta = {
  title: "Project",
  args: {},
  argTypes: contractToArgTypes(projectContract),
  render: (args) => {
    const attrs: Record<string, string> = {};
    if (args.variant !== undefined) attrs.variant = args.variant;
    if (args.width !== undefined) attrs.width = args.width;
    if (args.maxWidth !== undefined) attrs["max-width"] = String(args.maxWidth);
    if (args.background !== undefined) attrs.background = args.background;
    if (args.shadow !== undefined) attrs.shadow = args.shadow;
    if (args.border !== undefined) attrs.border = args.border;
    if (args.radius !== undefined) attrs.radius = args.radius;
    if (args.overflow !== undefined) attrs.overflow = args.overflow;
    if (args.padding !== undefined) attrs.padding = args.padding;
    const spec: RealElementSpec = {
      name: "project",
      attrs,
      html: PROTOTYPE_BODY,
    };
    return (
      <div style={{ background: "#f3f4f6", padding: "24px" }}>
        <RealElement spec={spec} />
      </div>
    );
  },
} satisfies Meta<ProjectProps>;

export default meta;
type Story = StoryObj<typeof meta>;

/** The default `<met-project>` - the polished, prototype-matching elevated card. */
export const PrototypeCard: Story = {};

/** `variant="plain"` - transparent, borderless, shadowless, still a real container. */
export const Plain: Story = {
  args: { variant: "plain" },
};

export const WidthReading: Story = {
  args: { width: "reading" },
};
export const WidthDefault: Story = {
  args: { width: "default" },
};
export const WidthWide: Story = {
  args: { width: "wide" },
};
export const WidthFull: Story = {
  args: { width: "full" },
};

export const ShadowNone: Story = {
  args: { shadow: "none" },
};
export const ShadowMedium: Story = {
  args: { shadow: "medium" },
};
export const ShadowStrong: Story = {
  args: { shadow: "strong" },
};

export const BackgroundSurface: Story = {
  args: { background: "surface" },
};
export const BackgroundAccentSoft: Story = {
  args: { background: "accent-soft" },
};

export const BorderStrong: Story = {
  args: { border: "strong" },
};
export const RadiusNone: Story = {
  args: { radius: "none" },
};
export const RadiusSm: Story = {
  args: { radius: "sm" },
};

/** Real `<met-tabs>`/`<met-tab>`/`<met-text>` content nested inside the wrapper, proving it doesn't interfere with them. */
export const NestedComponents: Story = {};

export const CustomMaxWidth: Story = {
  args: { maxWidth: 1360 },
};

export const PaddedSimplePage: Story = {
  args: { padding: "lg" },
  render: () => {
    const spec: RealElementSpec = {
      name: "project",
      attrs: { padding: "lg" },
      html: '<h1>A simple card page</h1><p>Padding is a convenience for a project page with no hero/tabs of its own - a structured page with a hero and tabs should normally leave <code>padding="none"</code> so its own sections own the spacing.</p>',
    };
    return (
      <div style={{ background: "#f3f4f6", padding: "24px" }}>
        <RealElement spec={spec} />
      </div>
    );
  },
};
