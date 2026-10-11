import { sample } from "../sampleAssets";
import type { ComponentDocDescriptor } from "./types";

const KOTSCHE = `<met reference
    id="kotsche-2026"
    author-short="Kötsche et al."
    year="2026"
    authors="Kötsche, A.; Maahn, M.; Ettrichrätz, V.; Kalesse-Los, H."
    publication-title="Snow microphysical processes in orographic turbulence revealed by cloud radar and in situ snowfall camera observations"
    container-title="Atmospheric Chemistry and Physics"
    volume="26"
    issue="4"
    pages="3277–3297"
    doi="10.5194/acp-26-3277-2026"
    type="article">
Kötsche, A., M. Maahn, V. Ettrichrätz, and H. Kalesse-Los, 2026: Snow microphysical processes in orographic turbulence revealed by cloud radar and in situ snowfall camera observations, //Atmospheric Chemistry and Physics//, 26(4), 3277–3297.
</met>`;

const VONTERZI = `<met reference
    id="vonterzi-2022"
    author-short="von Terzi et al."
    year="2022"
    authors="von Terzi, L.; Dias Neto, J.; Ori, D.; Myagkov, A.; Kneifel, S."
    publication-title="Ice microphysical processes in the dendritic growth layer"
    container-title="Atmospheric Chemistry and Physics"
    volume="22"
    pages="11795–11821"
    doi="10.5194/acp-22-11795-2022"
    type="article">
</met>`;

const SCHOLARLY_PAGE = `Snow microphysics in orographic turbulence was characterised by <met cite ref="kotsche-2026" mode="narrative">, building on observations of dendritic growth <met cite ref="vonterzi-2022">. The site overview is shown in <met xref target="fig-site">.

<met figure id="fig-site" src="${sample("satellite-view.svg")}" alt="Experiment site" title="Figure 1" caption="The main experiment site." width="360">

<met bibliography label="References">
${KOTSCHE}
${VONTERZI}
</met>`;

export const mathDocs: ComponentDocDescriptor = {
  name: "math",
  title: "Math",
  category: "Scientific",
  summary:
    "Inline or display LaTeX, typeset with the site's configured engine - invalid input degrades to readable source, never a broken page.",
  related: ["figure", "table"],
  presets: [
    {
      id: "inline",
      title: "Inline in a sentence",
      markup: `The saturation vapor pressure follows <met math tex="e_s(T)">, which grows roughly exponentially with temperature.`,
    },
    {
      id: "display",
      title: "Display equation",
      markup: `<met math tex="\\theta = T\\left(\\frac{p_0}{p}\\right)^{R_d/c_p}" display>`,
    },
    {
      id: "invalid",
      title: "Invalid LaTeX",
      markup: `<met math tex="\\frac{1}{" display>`,
    },
  ],
  quickStart: {
    id: "quick-start",
    title: "Inline math",
    markup: `Potential temperature <met math tex="\\theta"> is conserved in dry adiabatic motion.`,
  },
  examples: [
    {
      id: "hydrostatic",
      title: "Hydrostatic balance",
      markup: `<met math tex="\\frac{\\partial p}{\\partial z} = -\\rho g" display>`,
    },
    {
      id: "gas-law",
      title: "Ideal gas law (virtual temperature)",
      markup: `<met math tex="p = \\rho R_d T_v" display>`,
    },
    {
      id: "clausius",
      title: "Clausius–Clapeyron",
      markup: `<met math tex="\\frac{d e_s}{dT} = \\frac{L_v e_s}{R_v T^2}" display>`,
    },
    {
      id: "geostrophic",
      title: "Geostrophic wind",
      markup: `<met math tex="\\mathbf{V_g} = \\frac{1}{f \\rho} \\, \\hat{\\mathbf{k}} \\times \\nabla p" display>`,
    },
    {
      id: "stefan",
      title: "Stefan–Boltzmann law",
      markup: `<met math tex="F = \\sigma T^4" display>`,
    },
    {
      id: "cases",
      title: "Piecewise (precipitation type)",
      markup: `<met math tex="P(T) = \\begin{cases} \\text{snow} & T \\le 0^\\circ\\mathrm{C} \\\\ \\text{sleet} & 0 < T \\le 2^\\circ\\mathrm{C} \\\\ \\text{rain} & T > 2^\\circ\\mathrm{C} \\end{cases}" display>`,
    },
    {
      id: "matrix",
      title: "Stress tensor",
      markup: `<met math tex="\\mathbf{\\tau} = \\begin{pmatrix} \\tau_{xx} & \\tau_{xy} \\\\ \\tau_{yx} & \\tau_{yy} \\end{pmatrix}" display>`,
    },
    {
      id: "kalman",
      title: "Data-assimilation update",
      markup: `<met math tex="\\hat{x}_{i,j}^{(n)} = x_{i,j}^{(n-1)} + K\\left(y_{i,j} - Hx_{i,j}^{(n-1)}\\right)" display>`,
    },
    {
      id: "units",
      title: "Values with units",
      markup: `Rain rate <met math tex="R = 12.4\\ \\mathrm{mm\\,h^{-1}}"> at <met math tex="T = 12^\\circ\\mathrm{C}">.`,
    },
    {
      id: "in-sentence",
      title: "Math inside running text",
      markup: `Assuming hydrostatic balance <met math tex="\\left(\\frac{\\partial p}{\\partial z} = -\\rho g\\right)">, integrating from the surface to level <met math tex="z"> gives the hypsometric relationship between thickness and mean layer temperature.`,
    },
  ],
};

export const citeDocs: ComponentDocDescriptor = {
  name: "cite",
  title: "Cite",
  category: "Scientific",
  summary:
    "An inline citation that links to a <met reference> on the same page, formats the author/year label and shows a preview of the entry.",
  related: ["bibliography", "reference", "xref"],
  presets: [
    {
      id: "page",
      title: "Citations with a bibliography",
      markup: SCHOLARLY_PAGE,
    },
    {
      id: "modes",
      title: "Citation modes",
      markup: `Parenthetical <met cite ref="kotsche-2026">, narrative <met cite ref="kotsche-2026" mode="narrative">, bare <met cite ref="kotsche-2026" mode="bare">, custom text <met cite ref="kotsche-2026" text="Kötsche and colleagues (2026)">.

<met bibliography label="References">
${KOTSCHE}
</met>`,
    },
  ],
  quickStart: {
    id: "quick-start",
    title: "Cite a reference",
    markup: `As published in ACP <met cite ref="kotsche-2026">.

<met bibliography label="References">
${KOTSCHE}
</met>`,
  },
  examples: [],
};

export const bibliographyDocs: ComponentDocDescriptor = {
  name: "bibliography",
  title: "Bibliography",
  category: "Scientific",
  summary:
    "The reference list of a page: numbered, styled entries with DOI and BibTeX actions, backlinks to their citations, and citation previews.",
  related: ["reference", "cite", "xref"],
  presets: [
    {
      id: "page",
      title: "Bibliography with citations",
      markup: SCHOLARLY_PAGE,
    },
    {
      id: "soft",
      title: "Soft, comfortable",
      markup: `See <met cite ref="kotsche-2026"> and <met cite ref="vonterzi-2022">.

<met bibliography label="References" variant="soft" density="comfortable" heading-level="2">
${KOTSCHE}
${VONTERZI}
</met>`,
    },
    {
      id: "no-previews",
      title: "Previews disabled",
      markup: `Hover <met cite ref="kotsche-2026"> - no popover appears.

<met bibliography label="References" previews="false" numbered="false">
${KOTSCHE}
</met>`,
    },
  ],
  quickStart: {
    id: "quick-start",
    title: "A bibliography",
    markup: `<met bibliography label="References">
${KOTSCHE}
</met>`,
  },
  examples: [
    {
      id: "legacy",
      title: "Legacy presentation",
      description:
        '`variant="legacy"` matches the appearance of hand-written reference lists already on the wiki, so pages can migrate one entry at a time.',
      markup: `<met bibliography label="References" variant="legacy" actions="none" backlinks="false">
${KOTSCHE}
</met>`,
    },
  ],
  childTemplates: {
    reference: (i) =>
      `<met reference id="ref-${i + 1}" author-short="Author ${i + 1}" year="2024" publication-title="Title of work ${i + 1}">\n</met>`,
  },
};

export const referenceDocs: ComponentDocDescriptor = {
  name: "reference",
  title: "Reference entry",
  category: "Scientific",
  contextOf: "bibliography",
  summary:
    "One bibliography entry: structured metadata (authors, year, title, DOI, ...) that powers citation labels and previews, plus an optional formatted body.",
  related: ["bibliography", "cite"],
  presets: [
    {
      id: "in-bibliography",
      title: "Entry in a bibliography",
      markup: `Cited as <met cite ref="kotsche-2026">.

<met bibliography label="References">
${KOTSCHE}
</met>`,
    },
    {
      id: "metadata-only",
      title: "Metadata only (generated body)",
      markup: `Cited as <met cite ref="vonterzi-2022">.

<met bibliography label="References">
${VONTERZI}
</met>`,
    },
  ],
  quickStart: {
    id: "quick-start",
    title: "A reference",
    markup: `<met bibliography label="References">
${VONTERZI}
</met>`,
  },
  examples: [],
};

export const xrefDocs: ComponentDocDescriptor = {
  name: "xref",
  title: "Xref",
  category: "Scientific",
  summary:
    "An inline cross-reference to a figure on the same page, labelled from the figure's title (Figure 2 / Fig. 2) with a preview of the target.",
  related: ["figure", "cite"],
  presets: [
    {
      id: "figure-ref",
      title: "Reference a figure",
      markup: `Turbulence enhances riming, as shown in <met xref target="fig-turbulence"> and, in short form, <met xref target="fig-turbulence" format="short">.

<met figure id="fig-turbulence" src="${sample("radar-3.svg")}" alt="Doppler spectra" title="Figure 2" caption="Doppler spectra during a turbulent episode." width="360">`,
    },
  ],
  quickStart: {
    id: "quick-start",
    title: "Cross-reference",
    markup: `See <met xref target="fig-chart">.

<met figure id="fig-chart" src="${sample("synoptic-chart.svg")}" alt="Surface analysis" title="Figure 1" caption="Surface analysis." width="320">`,
  },
  examples: [
    {
      id: "custom-text",
      title: "Custom link text",
      markup: `Details in <met xref target="fig-detail" text="the detail panel">.

<met figure id="fig-detail" src="${sample("radar-5.svg")}" alt="Detail" title="Figure 3" caption="Detail panel." width="300">`,
    },
  ],
};
