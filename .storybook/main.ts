import type { StorybookConfig } from "@storybook/react-vite";

const config: StorybookConfig = {
  stories: [
    "../src/components/**/*.mdx",
    "../src/components/**/*.stories.@(ts|tsx)",
  ],
  addons: ["@storybook/addon-a11y", "@storybook/addon-docs"],
  framework: "@storybook/react-vite",
  // Serves .storybook/public/ at the site root: the brand mark (theme.ts's
  // brandImage) and the sample media the examples show.
  staticDirs: ["./public"],
  // Docgen: every story renders the real custom elements through the
  // contract-driven docs pipeline (src/components/docs/), and props,
  // types, defaults and descriptions come from the component contracts
  // (contractToArgTypes, DocBlocks' ApiReference) - no story points
  // `component:` at a React component for docgen to analyse. The previous
  // comment here claimed react-docgen-typescript while the setting was
  // react-docgen; neither contributes anything now, so docgen is off.
  typescript: {
    reactDocgen: false,
  },
  // Component/docs manifest JSON (manifests/components.json,
  // manifests/docs.json in a built Storybook - see
  // https://storybook.js.org/docs/ai/manifests; experimental as of 10.6).
  // Every docs page's MDX source is in it, which is useful to tooling.
  // Its per-component prop data comes only from React docgen, which cannot
  // describe custom elements (those entries report "No component found");
  // the machine-readable component API is dist/custom-elements.json,
  // html-custom-data.json and met-components.d.ts, generated from the
  // contracts. tests/storybook/site.spec.ts checks the docs entries.
  features: {
    componentsManifest: true,
  },
  // Sidebar order. Must be a literal (Storybook reads it statically); it is
  // derived from the documentation descriptors and kept in sync by
  // src/components/docs/page/navigation.test.ts.
  storySorts: [
    {
      order: [
        "Guides",
        [
          "Introduction",
          "Getting started",
          "Writing a project page",
          "Cards and math: what changed",
          "Foundations",
          "Recipes",
          "Bibliography system",
          "Images and performance",
          "Case Studies",
        ],
        "Components",
        [
          "Media",
          ["Figure", "Figure grid", "Slider", "Slide"],
          "Layout & content",
          [
            "Tabs",
            "Tab",
            "Text",
            "Project",
            "Project header",
            "Project section",
            "Project body",
            "Project references",
            "Card grid",
            "Card",
            "Card section",
            "Homepage hero",
            "Logo grid",
            "Logo",
            "Page section",
            "Page SEO metadata",
            "Table",
          ],
          "Scientific",
          ["Math", "Cite", "Bibliography", "Reference entry", "Xref"],
        ],
        "Tools",
        "Reference",
      ],
    },
  ],
};
export default config;
