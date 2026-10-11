import type { StorybookConfig } from "@storybook/react-vite";

const config: StorybookConfig = {
  stories: [
    "../src/components/**/*.mdx",
    "../src/components/**/*.stories.@(ts|tsx)",
  ],
  addons: ["@storybook/addon-a11y", "@storybook/addon-docs"],
  framework: "@storybook/react-vite",
  // Serves .storybook/public/ at the site root - the brand mark (theme.ts's
  // brandImage) and favicon (manager-head.html) both reference files here.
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
  docs: {},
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
};
export default config;
