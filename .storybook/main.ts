import type { StorybookConfig } from "@storybook/react-vite";

const config: StorybookConfig = {
  stories: [
    "../src/components/**/*.stories.@(ts|tsx)",
    "../src/components/**/*.mdx",
  ],
  addons: ["@storybook/addon-a11y", "@storybook/addon-docs"],
  framework: "@storybook/react-vite",
  // Serves .storybook/public/ at the site root - the brand mark (theme.ts's
  // brandImage) and favicon (manager-head.html) both reference files here.
  staticDirs: ["./public"],
  // react-docgen-typescript (rather than the faster default react-docgen)
  // is what actually resolves this project's prop types correctly - every
  // component's props type is an intersection (`FrameProps & { ... }`,
  // see shared/frameProps.ts), which plain react-docgen does not expand.
  typescript: {
    reactDocgen: "react-docgen-typescript",
    reactDocgenTypescriptOptions: {
      shouldExtractLiteralValuesFromEnum: true,
      shouldRemoveUndefinedFromOptional: true,
    },
  },
  docs: {},
};
export default config;
