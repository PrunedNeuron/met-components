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
  // manifests/docs.json in a built Storybook) - Storybook 10.6+'s own
  // built-in, structured "what does this library actually contain"
  // export, generated from the exact same react-docgen-typescript +
  // Autodocs/MDX metadata this Storybook already produces for humans, at
  // zero extra dependency cost. Exactly the kind of automatically-derived
  // documentation artifact this project's contracts-driven docs layer
  // already aims for, just for machine/agent consumers instead of a
  // browser - see https://storybook.js.org/docs/ai/manifests. Preview/
  // experimental as of 10.6; if a future Storybook upgrade renames or
  // removes this flag, the rest of this Storybook is entirely unaffected
  // (this is additive, generated output - nothing here reads it back).
  features: {
    componentsManifest: true,
  },
};
export default config;
