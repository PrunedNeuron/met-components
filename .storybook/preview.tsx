import type { Preview } from "@storybook/react-vite";
import figureCss from "../src/components/figure/Figure.css?raw";
import figureGridCss from "../src/components/figure-grid/FigureGrid.css?raw";
import mathCss from "../src/components/math/Math.css?raw";
// The real component CSS (figure-base.css + each component's own file)
// is written to be adopted into a Shadow DOM (`:host { ... }` for
// component-level design tokens - see figure-base.css's own header
// comment). Storybook renders the plain React components directly, with
// no shadow root, so `:host` never matches anything there. Rather than
// hand-maintain a second copy of those token defaults for docs preview
// only (a maintenance trap this project explicitly tries to avoid, see
// shared/frameProps.ts's header comment on the same theme), this loads
// the exact same CSS text the real build uses and mechanically rewrites
// `:host` to `:root` at preview time - the true production stylesheet
// is still the only place these rules are authored.
import figureBaseCss from "../src/shared/figure-base.css?raw";

const previewStyles = [figureBaseCss, figureCss, figureGridCss, mathCss]
  .map((css) => css.replaceAll(":host", ":root"))
  .join("\n");

if (typeof document !== "undefined") {
  const styleEl = document.createElement("style");
  styleEl.setAttribute("data-source", "met-components-preview-tokens");
  styleEl.textContent = previewStyles;
  document.head.appendChild(styleEl);
}

const preview: Preview = {
  parameters: {
    controls: {
      matchers: {
        color: /(background|color)$/i,
        date: /Date$/i,
      },
    },
    a11y: {
      test: "todo",
    },
    options: {
      storySort: {
        order: ["Introduction", "Figure", "FigureGrid", "Math"],
      },
    },
  },
};

export default preview;
