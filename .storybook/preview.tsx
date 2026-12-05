import type { Preview } from "@storybook/react-vite";
// Self-hosted (no request to a third-party font service): Inter and
// JetBrains Mono, the weights the theme and docs use.
import "@fontsource/inter/400.css";
import "@fontsource/inter/500.css";
import "@fontsource/inter/600.css";
import "@fontsource/inter/700.css";
import "@fontsource/jetbrains-mono/400.css";
import "@fontsource/jetbrains-mono/500.css";
import cardGridCss from "../dokuwiki-plugin/metcomponents/inc/card-grid.css?raw";
import cardSectionCss from "../dokuwiki-plugin/metcomponents/inc/card-section.css?raw";
import fallbackCss from "../dokuwiki-plugin/metcomponents/inc/fallback.css?raw";
import layoutCss from "../dokuwiki-plugin/metcomponents/inc/layout.css?raw";
import projectCss from "../dokuwiki-plugin/metcomponents/inc/project.css?raw";
import sliderCss from "../dokuwiki-plugin/metcomponents/inc/slider.css?raw";
import tableCss from "../dokuwiki-plugin/metcomponents/inc/table.css?raw";
import tabsCss from "../dokuwiki-plugin/metcomponents/inc/tabs.css?raw";
import textCss from "../dokuwiki-plugin/metcomponents/inc/text.css?raw";
import theme from "./theme";

/**
 * Every story and docs example renders the REAL registered custom
 * elements (see src/components/docs/builder/), which adopt their own
 * component CSS into their own Shadow DOM exactly as on a wiki page. The
 * only page-level CSS a real page gets is what the DokuWiki plugin's
 * action.php injects - these plain stylesheets, in the same order -
 * so the preview injects exactly those and nothing else (no global token
 * or `:host` rewrites that would make the preview differ from production).
 */
const PLUGIN_STYLESHEETS: [string, string][] = [
  ["fallback.css", fallbackCss],
  ["tabs.css", tabsCss],
  ["text.css", textCss],
  ["project.css", projectCss],
  ["layout.css", layoutCss],
  ["table.css", tableCss],
  ["card-grid.css", cardGridCss],
  ["card-section.css", cardSectionCss],
  ["slider.css", sliderCss],
];

if (typeof document !== "undefined") {
  for (const [name, css] of PLUGIN_STYLESHEETS) {
    const style = document.createElement("style");
    style.setAttribute("data-source", `metcomponents/inc/${name}`);
    style.textContent = css;
    document.head.appendChild(style);
  }
}

const preview: Preview = {
  parameters: {
    controls: {
      matchers: {
        color: /(background|Color)$/,
      },
      sort: "requiredFirst",
    },
    // Accessibility violations are failures, not "todo": every story and
    // docs page is scanned with axe by tests/browser/storybook-a11y.spec.ts
    // (CI), and the addon panel reports them in the UI.
    a11y: {
      test: "error",
    },
    docs: {
      theme,
      codePanel: true,
      toc: {
        headingSelector: "h2, h3",
        ignoreSelector: ".mcb h3, .mcb h4, .mcb-api h4, .mcb-gallery h3",
      },
    },
    backgrounds: {
      options: {
        light: { name: "light", value: "#ffffff" },
        surface: { name: "surface", value: "#eeeeef" },
        dark: { name: "dark", value: "#17171a" },
      },
    },
    viewport: {
      options: {
        phone: {
          name: "Phone (390)",
          styles: { width: "390px", height: "844px" },
        },
        tablet: {
          name: "Tablet (768)",
          styles: { width: "768px", height: "1024px" },
        },
        desktop: {
          name: "Desktop (1440)",
          styles: { width: "1440px", height: "900px" },
        },
      },
    },
    options: {
      // Must be a literal (Storybook reads it statically). It is derived
      // from the documentation descriptors and kept in sync by
      // src/components/docs/page/navigation.test.ts.
      storySort: {
        order: [
          "Guides",
          [
            "Introduction",
            "Getting started",
            "Cards and math: what changed",
            "Foundations",
            "Recipes",
            "Images and performance",
            "Case Studies",
          ],
          "Components",
          [
            "Media",
            [
              "Figure",
              "Figure grid",
              "Carousel",
              "Carousel slide",
              "Slider",
              "Slide",
            ],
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
    },
  },
  initialGlobals: {
    backgrounds: { value: "light" },
  },
};

export default preview;
