// Self-hosted (no request to a third-party font service). The manager's
// bundler inlines fonts into its CSS, so only the Latin subsets - all the
// sidebar and toolbar show - of the weights the theme uses.
import "@fontsource/inter/latin-400.css";
import "@fontsource/inter/latin-600.css";
import "@fontsource/inter/latin-700.css";
import "@fontsource/jetbrains-mono/latin-400.css";
import { addons } from "storybook/manager-api";
import theme from "./theme";

addons.setConfig({
  theme,
  sidebar: {
    showRoots: true,
  },
});
