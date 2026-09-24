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
// figure-base.css's `@import "./generated-tokens.css"` resolves relative
// to the built CSS file's own URL normally - but once pulled in as a raw
// string and injected as an inline <style> tag (below), that import
// resolves against the PAGE's URL instead, 404ing in the preview iframe.
// Importing the generated file directly and splicing its text in place of
// the `@import` line sidesteps that without needing two copies of the
// token values by hand.
import generatedTokensCss from "../src/shared/generated-tokens.css?raw";
import theme from "./theme";

// Carousel/CarouselSlide are deliberately absent here - their own stories
// never render the plain React component this rewrite targets at all
// (see Carousel.stories.tsx's own comment on why: Carousel reads its
// slides from a real Shadow DOM host's light-DOM children, which a plain
// React render can never have). They render the REAL, registered custom
// element instead, which already adopts Carousel.css/CarouselSlide.css
// into its own real Shadow DOM via defineMetElement - no `:host`
// rewriting needed, or possible, for a genuinely shadow-rooted element.
const previewStyles = [
  figureBaseCss.replace(
    '@import "./generated-tokens.css";',
    generatedTokensCss,
  ),
  figureCss,
  figureGridCss,
  mathCss,
]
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
      sort: "requiredFirst",
    },
    a11y: {
      test: "todo",
    },
    docs: {
      theme,
      toc: {
        headingSelector: "h2, h3",
      },
    },
    backgrounds: {
      options: {
        light: { name: "light", value: "#ffffff" },
        surface: { name: "surface", value: "#eeeeef" },
        dark: { name: "dark", value: "#17171a" },
      },
    },
    options: {
      storySort: {
        order: [
          "Introduction",
          "Foundations",
          "Playground",
          "Figure",
          "FigureGrid",
          "Math",
          "Carousel",
          "CarouselSlide",
          "Cite",
          "Bibliography",
          "Reference entry",
          "Xref",
          "Recipes",
          "Case Studies",
          "Reference",
        ],
      },
    },
  },
  initialGlobals: {
    backgrounds: { value: "light" },
  },
};

export default preview;
