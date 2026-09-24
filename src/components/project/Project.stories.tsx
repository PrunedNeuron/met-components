import type { Meta, StoryObj } from "@storybook/react-vite";
import { projectContract } from "../../contracts/project.contract";
import { contractToArgTypes } from "../docs/contractToArgTypes";
import { RealElement, type RealElementSpec } from "../docs/RealElement";
import type { ProjectProps } from "./Project";

const PLACEHOLDER_FIGURE_SRC =
  "data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='900' height='500'%3E%3Crect width='900' height='500' fill='%232f6feb'/%3E%3C/svg%3E";

/**
 * Reproduces the important STRUCTURE of the supplied CORSIPP scholarly
 * prototype - a hero (kicker-less heading + metadata), a direct
 * `<met-tabs>` child, and one representative panel with a centered
 * reading column and a figure - not the entire CORSIPP document. This is
 * what `ArticlePrototype`/`PrototypeCard` below actually mount, so a
 * layout regression (a squeezed reading column, a floating rather than
 * divider-bounded tab strip, ...) is visible here rather than hidden
 * behind a bare heading + paragraph the way this story used to be.
 */
const ARTICLE_PROTOTYPE_BODY = `
<h1>Characterization of orography-influenced riming and secondary ice production and their effects on precipitation rates using radar polarimetry and Doppler spectra (CORSIPP)</h1>
<p id="story-meta"><strong>Project based at:</strong> University of Leipzig &middot; <strong>Project team:</strong> Anton Kötsche (PhD Student), Isabelle Steinke (PostDoc), Veronika Ettrichrätz (PostDoc), Heike Kalesse-Los (PI), Maximilian Maahn (PI)</p>
<met-tabs label="CORSIPP report years">
  <met-tab id="abstract" label="Abstract">
    <h3 data-met-tab-fallback-heading>Abstract</h3>
    <met-text justify wrap="pretty">
      <p>Snowfall plays an important role in the Earth's water cycle, especially in orographically complex regions. However, snowfall in these regions is still poorly understood and subject to many uncertainties. CORSIPP aims to answer the following questions: which processes influence snowfall formation and snowfall rates in orographically complex terrain, which microphysical processes dominate precipitation formation, and what are the external forcing factors in complex terrain.</p>
      <p>The project focuses on secondary ice production (SIP), especially in connection with riming processes, and analyses the influence of turbulence and frontal systems on snowfall in the Colorado Rocky Mountains as part of the SAIL campaign.</p>
    </met-text>
    <met-figure
      src="${PLACEHOLDER_FIGURE_SRC}"
      width="900"
      caption="Google Earth view of the main SAIL experiment site in the Rocky Mountains."
    ></met-figure>
  </met-tab>
  <met-tab id="final-report-2026" label="Final Report 2026">
    <h3 data-met-tab-fallback-heading>Final Report 2026</h3>
    <met-text justify wrap="pretty">
      <p>The project CORSIPP is dedicated to understanding riming and secondary ice production (SIP) processes in complex terrain.</p>
    </met-text>
  </met-tab>
  <met-tab id="2025" label="2025">
    <h3 data-met-tab-fallback-heading>2025</h3>
    <met-text justify wrap="pretty">
      <p>Polarimetric radars provide variables like the specific differential phase (KDP) to detect fingerprints of dendritic growth in the dendritic growth layer (DGL) and secondary ice production, both critical for precipitation formation.</p>
    </met-text>
  </met-tab>
  <met-tab id="2024" label="2024">
    <h3 data-met-tab-fallback-heading>2024</h3>
    <met-text justify wrap="pretty">
      <p>In the first project year, simultaneous snowfall measurements with VISSS and LIMRAD94 were performed at the Rocky Mountain Biological Lab.</p>
    </met-text>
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
 * exactly as a real DokuWiki page would render them - including
 * `layout="article"`'s own composition, since it's pure CSS with no
 * separate React implementation for Storybook to fall back to.
 */
const meta = {
  title: "Project",
  args: {},
  argTypes: contractToArgTypes(projectContract),
  render: (args) => {
    const attrs: Record<string, string> = {};
    if (args.layout !== undefined) attrs.layout = args.layout;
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
      html: ARTICLE_PROTOTYPE_BODY,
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

/**
 * The default `<met-project>` - `layout="article"` (the default) over
 * the polished, prototype-matching elevated card: hero, a direct
 * `<met-tabs>` child bounded by exactly one divider line above and
 * below, a centered 930px reading column, and a figure. This is the
 * story to compare directly against the supplied CORSIPP prototype.
 */
export const ArticlePrototype: Story = {};

/** Deprecated name for `ArticlePrototype` - kept so existing links/screenshots referencing it still resolve. */
export const PrototypeCard: Story = {};

/** `layout="box"` - the plain generic-card behavior with no hero/tab-strip integration at all. */
export const LayoutBox: Story = {
  args: { layout: "box" },
};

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

/** Real `<met-tabs>`/`<met-tab>`/`<met-text>`/`<met-figure>` content nested inside the wrapper, proving it doesn't interfere with them. */
export const NestedComponents: Story = {};

export const CustomMaxWidth: Story = {
  args: { maxWidth: 1360 },
};

export const PaddedSimplePage: Story = {
  args: { padding: "lg", layout: "box" },
  render: () => {
    const spec: RealElementSpec = {
      name: "project",
      attrs: { padding: "lg", layout: "box" },
      html: '<h1>A simple card page</h1><p>Padding is a convenience for a project page with no hero/tabs of its own - a structured page with a hero and tabs should normally leave <code>layout="article"</code> (the default) and <code>padding="none"</code> so its own sections own the spacing instead.</p>',
    };
    return (
      <div style={{ background: "#f3f4f6", padding: "24px" }}>
        <RealElement spec={spec} />
      </div>
    );
  },
};

/**
 * Viewport stories - `layout="article"`'s responsive gutters key off
 * this component's own available width (a container query, not the
 * viewport - see project.css's own `container: met-project /
 * inline-size`), so constraining the wrapper `<div>` to a fixed width
 * exercises the identical code path a real narrow viewport would,
 * without depending on Storybook's own viewport addon/iframe sizing.
 * Compare `ViewportMobile393`/`ViewportMobile430` directly against the
 * supplied prototype's own mobile screenshot.
 */
function viewportStory(width: number): Story {
  return {
    render: (args) => {
      const attrs: Record<string, string> = {};
      if (args.layout !== undefined) attrs.layout = args.layout;
      const spec: RealElementSpec = {
        name: "project",
        attrs,
        html: ARTICLE_PROTOTYPE_BODY,
      };
      return (
        <div style={{ background: "#f3f4f6", padding: "16px", width }}>
          <RealElement spec={spec} />
        </div>
      );
    },
  };
}

export const ViewportDesktop1440: Story = viewportStory(1440);
export const ViewportTablet768: Story = viewportStory(768);
export const ViewportMobile430: Story = viewportStory(430);
export const ViewportMobile393: Story = viewportStory(393);
