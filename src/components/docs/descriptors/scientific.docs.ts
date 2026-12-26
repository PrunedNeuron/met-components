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

const CHEN = `<met reference id="chen-2021" authors="Chen, J.-Y.; Trömel, S.; Ryzhkov, A.; Simmer, C." year="2021" publication-title="Assessing the benefits of specific attenuation for quantitative precipitation estimation with a C-band radar network" container-title="Journal of Hydrometeorology" volume="22" issue="10" pages="2617-2631" doi="10.1175/JHM-D-20-0299.1" type="article">
Chen and colleagues, //Journal of Hydrometeorology//, [[https://doi.org/10.1175/JHM-D-20-0299.1|read the paper]].
</met>`;

const FORMATTING_CONTROLS = `<met bibliography label="References" content-source="generated" author-style="meteo">
${CHEN}
<met reference id="chen-manual" content-source="manual" authors="Chen, J.-Y." year="2021" publication-title="Manual override">
An authored entry with //formatting// and a [[https://doi.org/10.1175/JHM-D-20-0299.1|working link]].
</met>
</met>`;

const FRECH = `<met reference
    id="frech-2017"
    year="2017"
    authors="Frech, M.; Hagen, M.; Mammen, T."
    publication-title="Monitoring the absolute calibration of a polarimetric weather radar"
    container-title="Journal of Atmospheric and Oceanic Technology"
    volume="34"
    doi="10.1175/JTECH-D-16-0076.1"
    type="article">
Frech, M., M. Hagen, and T. Mammen, 2017: Monitoring the absolute calibration of a polarimetric weather radar, //J. Atmos. Oceanic Technol.//, 34, [[https://doi.org/10.1175/JTECH-D-16-0076.1|doi:10.1175/JTECH-D-16-0076.1]].
</met>`;

const GRABOWSKI = `<met reference id="grabowski-2014" year="2014" authors="Grabowski, W. W." publication-title="Extracting microphysical impacts in large-eddy simulations of shallow convection" container-title="Journal of the Atmospheric Sciences" volume="71" pages="4493–4499" doi="10.1175/JAS-D-14-0231.1" type="article">
Grabowski, W. W., 2014: Extracting microphysical impacts in large-eddy simulations of shallow convection, //J. Atmos. Sci.//, 71, 4493–4499.
</met>
<met reference id="grabowski-2015" year="2015" authors="Grabowski, W. W." publication-title="Untangling microphysical impacts on deep convection applying a novel modeling methodology" container-title="Journal of the Atmospheric Sciences" volume="72" pages="2446–2464" doi="10.1175/JAS-D-14-0307.1" type="article">
Grabowski, W. W., 2015: Untangling microphysical impacts on deep convection applying a novel modeling methodology, //J. Atmos. Sci.//, 72, 2446–2464.
</met>
<met reference id="grabowski-morrison-2016" year="2016" authors="Grabowski, W. W.; Morrison, H." publication-title="Untangling microphysical impacts on deep convection applying a novel modeling methodology. Part II: Double-moment microphysics" container-title="Journal of the Atmospheric Sciences" volume="73" issue="9" pages="3749–3770" doi="10.1175/JAS-D-15-0367.1" type="article">
Grabowski, W. W., and H. Morrison, 2016: Untangling microphysical impacts on deep convection applying a novel modeling methodology. Part II: Double-moment microphysics, //J. Atmos. Sci.//, 73(9), 3749–3770.
</met>`;

/** The same two entries with ids unique to one gallery section. */
const galleryEntries = (suffix: string) =>
  `${KOTSCHE.replace('id="kotsche-2026"', `id="kotsche-2026-${suffix}"`)}
${FRECH.replace('id="frech-2017"', `id="frech-2017-${suffix}"`)}`;

const GALLERY = (
  [
    ["plain", "Plain - a minimal list with hairline rules", ""],
    ["soft", "Soft - the same in one subtle panel", ""],
    ["cards", "Cards - one flat card per entry", ""],
    ["legacy", "Legacy - an ordinary DokuWiki bullet list", ""],
  ] as const
)
  .map(
    ([variant, title, extra]) => `==== ${title} ====

<met bibliography label="${title}" variant="${variant}"${extra}>
${galleryEntries(variant)}
</met>`,
  )
  .join("\n\n");

/** Authored bodies only, no metadata attributes: the department's usual
 * form, as pages written before metadata attributes existed carry it. */
const BODY_ONLY = `<met reference id="chen-body">
Chen, J.-Y., S. Trömel, A. Ryzhkov, C. Simmer, 2021: Assessing the benefits of specific attenuation for quantitative precipitation estimation with a C-band radar network, //Journal of Hydrometeorology//, 22(10), 2617-2631, [[https://doi.org/10.1175/JHM-D-20-0299.1]].
</met>
<met reference id="grabowski-body">
Grabowski, W. W., and H. Morrison, 2016: Untangling microphysical impacts on deep convection applying a novel modeling methodology. Part II: Double-moment microphysics, //Journal of the Atmospheric Sciences//, 73(9), 3749-3770, [[https://doi.org/10.1175/JAS-D-15-0367.1]].
</met>`;

/** One entry rendered under each DOI style. */
const DOI_STYLES = (
  [
    ["url", "Full URL (default)"],
    ["doi", "doi: prefix"],
    ["label", "DOI: label"],
    ["identifier", "Bare identifier"],
    ["link", "Short link"],
    ["none", "Hidden"],
  ] as const
)
  .map(
    ([style, title]) => `==== ${title} ====

<met bibliography label="${title}" variant="plain" doi-style="${style}">
${VONTERZI.replace('id="vonterzi-2022"', `id="vonterzi-2022-doi-${style}"`)}
</met>`,
  )
  .join("\n\n");

/** One entry rendered under each journal/title style. */
const PRESENTATION = (
  [
    ["Default - italic journal, plain title", ""],
    [
      "Plain journal, quoted title",
      ' container-style="plain" title-style="quoted"',
    ],
    [
      "Bold journal, italic title",
      ' container-style="bold" title-style="italic"',
    ],
  ] as const
)
  .map(
    ([title, extra], index) => `==== ${title} ====

<met bibliography label="${title}" variant="plain"${extra}>
${VONTERZI.replace('id="vonterzi-2022"', `id="vonterzi-2022-style-${index}"`)}
</met>`,
  )
  .join("\n\n");

const MULTI_CITE_TEXT = `The piggybacking technique <met cite ref="grabowski-2014 grabowski-2015 grabowski-morrison-2016"> runs two microphysics schemes in one simulation; <met cite ref="grabowski-2014 grabowski-2015" mode="narrative"> introduced it for shallow and deep convection.`;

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
    {
      id: "numbered",
      title: "Numbered equations and references",
      markup: `<met math tex="\\begin{equation}\\label{hydro}\\frac{\\partial p}{\\partial z} = -\\rho g\\end{equation}" display>
Integrating <met math tex="\\eqref{hydro}"> from the surface upward gives the hypsometric equation.`,
    },
    {
      id: "chemistry",
      title: "Chemical equations (mhchem)",
      markup: `<met math tex="\\ce{O3 + h\\nu -> O2 + O(^1D)}" display>
Dissolved <met math tex="\\ce{CO2}"> forms carbonic acid, <met math tex="\\ce{CO2 + H2O <=> H2CO3}">.`,
    },
    {
      id: "delimiters",
      title: "Dollar math inside component text",
      markup: `<met text>
The Coriolis parameter is $f = 2\\Omega \\sin\\varphi$, and $$\\nabla \\cdot \\mathbf{v} = 0$$ holds for incompressible flow. Prices such as $5 and $10 stay text.
</met>`,
    },
    {
      id: "numbering-control",
      title: "Choosing what is numbered",
      description:
        "With the default `ams` numbering, `equation` and `align` are numbered and their starred forms are not. `numbered` overrides that per element, and `\\eqref` can point at any labelled row.",
      markup: `<met math tex="\\begin{align} u &= -\\frac{1}{f\\rho}\\frac{\\partial p}{\\partial y} \\label{ug} \\\\ v &= \\frac{1}{f\\rho}\\frac{\\partial p}{\\partial x} \\label{vg} \\end{align}" display>
<met math tex="\\begin{equation*} f = 2\\Omega\\sin\\varphi \\end{equation*}" display>
<met math tex="\\zeta_g = \\nabla^2 p / (f\\rho)" display numbered="true">
<met math tex="\\begin{equation} F = \\sigma T^4 \\end{equation}" display numbered="false">
The meridional component <met math tex="\\eqref{vg}"> follows from the zonal one <met math tex="\\eqref{ug}">.`,
    },
    {
      id: "tag-and-align",
      title: "Custom tags and alignment",
      description:
        "`tag` writes a fixed label (shorthand for `\\tag{}`); `align` moves a display equation to the start or end.",
      markup: `<met math tex="p = \\rho R_d T_v" display tag="A1" align="start">
<met math tex="\\frac{d e_s}{dT} = \\frac{L_v e_s}{R_v T^2}" display tag="CC">
<met math tex="F = \\sigma T^4" display align="end">`,
    },
    {
      id: "units-symbols",
      title: "Units and symbols (gensymb, cancel, color)",
      description:
        "Loaded only on pages that use them, like every optional package.",
      markup: `<met math tex="T = 12\\,\\celsius,\\quad \\alpha = 30\\degree,\\quad \\frac{\\cancel{\\rho} g}{\\cancel{\\rho}} = g,\\quad {\\color{#b40000} \\boldsymbol{\\nabla}} \\cdot \\mathbf{v}" display>`,
    },
    {
      id: "duplicate-label",
      title: "A label used twice",
      description:
        'The second equation reports the clash (`met-math-error` with `kind: "duplicate-label"`) and still renders.',
      markup: `<met math tex="\\begin{equation}\\label{dup} a = b \\end{equation}" display>
<met math tex="\\begin{equation}\\label{dup} c = d \\end{equation}" display>`,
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
      id: "math-preview",
      title: "Math in a citation preview",
      markup: `See the example study <met cite ref="flux-demo">.

<met bibliography label="References">
<met reference id="flux-demo" content-source="manual" authors="Example, A." year="2025" publication-title="Estimating heat flux $F$" container-title="Studies of $T$">
Example, A. (2025). Estimating heat flux $F$. Studies of $T$.
</met>
</met>`,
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
  examples: [
    {
      id: "multiple",
      title: "Several references in one citation",
      description:
        'List several ids in `ref`. Years of one author are grouped and each item links to its own entry, as journals print it; `collapse="none"` lists every item in full.',
      markup: `${MULTI_CITE_TEXT}

<met bibliography label="References" variant="plain">
${GRABOWSKI}
</met>`,
    },
    {
      id: "locators",
      title: "Prefixes, locators and author-only forms",
      description:
        '`prenote` and `postnote` go inside the brackets (biblatex\'s pre- and post-notes); `mode="author"` and `mode="year"` split a citation around your own sentence.',
      markup: `Calibration drifts are small <met cite ref="frech-2017" prenote="see" postnote="Fig. 3">. <met cite ref="frech-2017" mode="author"> monitored the calibration for several years <met cite ref="frech-2017" mode="year">.

<met bibliography label="References" variant="plain">
${FRECH}
</met>`,
    },
    {
      id: "numeric",
      title: "Numeric citations",
      description:
        'With `citation-style="numeric"` on the bibliography, every citation of it reads as numbers - [1], with runs compressed to ranges - and the entries are marked [1], [2], ...',
      markup: `Piggybacking separates direct and indirect effects <met cite ref="grabowski-2014 grabowski-2015 grabowski-morrison-2016">, also for radar calibration studies <met cite ref="frech-2017" mode="narrative">.

<met bibliography label="References" citation-style="numeric" variant="legacy">
${GRABOWSKI}
${FRECH}
</met>`,
    },
    {
      id: "scope",
      title: "Two bibliographies on one page",
      description:
        "Each bibliography numbers its own entries. A citation follows the bibliography of its first reference, or the one named by `scope`; an entry from another bibliography is cited author-year beside the numbers, so a number is never ambiguous.",
      markup: `Calibration is monitored continuously <met cite ref="frech-2017-scope" scope="primary-refs">, also with piggybacking runs <met cite ref="grabowski-2014 frech-2017-scope" scope="primary-refs">.

<met bibliography id="primary-refs" label="Primary sources" citation-style="numeric" variant="legacy">
${FRECH.replace('id="frech-2017"', 'id="frech-2017-scope"')}
</met>

<met bibliography label="Further reading" variant="legacy">
${GRABOWSKI.split("</met>")[0]}</met>
</met>`,
    },
    {
      id: "in-caption",
      title: "A citation in a figure caption",
      description:
        "Captions accept citations and cross-references like body text. The caption's citation links, previews and counts once, however often the caption is shown (the lightbox shows a copy).",
      markup: `<met figure id="fig-cited" src="${sample("radar-3.svg")}" alt="Doppler spectra" title="Figure 1" caption="Doppler spectra in turbulence, after <met cite ref="kotsche-2026-caption" mode="narrative">." width="360">

<met bibliography label="References">
${KOTSCHE.replace('id="kotsche-2026"', 'id="kotsche-2026-caption"')}
</met>`,
    },
  ],
};

export const bibliographyDocs: ComponentDocDescriptor = {
  name: "bibliography",
  title: "Bibliography",
  wide: true,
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
    {
      id: "formatting-controls",
      title: "Generated entries and author styles",
      markup: FORMATTING_CONTROLS,
    },
    {
      id: "profile",
      title: "Profiles and per-entry overrides",
      markup: `Radar networks <met cite ref="chen-profile">, calibration <met cite ref="frech-profile">.

<met bibliography label="References" profile="meteo" link-target="same-tab" variant="plain">
<met reference id="chen-profile" authors="Chen, J.-Y.; Trömel, S." year="2020" publication-title="Radar networks for precipitation estimation" container-title="J. Hydrometeor." volume="21" pages="1–10" doi="10.1175/JHM-D-19-0001.1">
</met>
<met reference id="frech-profile" profile="surname-ampersand" link-target="new-tab" authors="Frech, M.; Hagen, M.; Mammen, T." year="2017" publication-title="Monitoring the absolute calibration of a polarimetric weather radar" container-title="J. Atmos. Oceanic Technol." volume="34" pages="599–615" doi="10.1175/JTECH-D-16-0076.1">
</met>
</met>`,
    },
    {
      id: "list-ingestion",
      title: "A DokuWiki list read as references",
      markup: `<met bibliography label="References" extract="auto" type-hint="inproceedings">
  - Mühlbauer, K., 2026: Xradar in Practice: Making Interoperable, Standards-Based Radar Data Exchange Work in an Open-Source Ecosystem. 13th European Conference on Radar in Meteorology and Hydrology (ERAD 2026), 24 – 28 August 2026, Belgrade, Serbia, oral presentation.
  - Köcher, G., F. Ewald, C. Heske, and T. Zinner, 2025: A statistical evaluation of cloud microphysics schemes in a numerical weather prediction model with polarimetric radar observations, PrePEP - Conference: Precipitation Processes – Estimation and Prediction, 16-21 March 2025, University of Bonn, Germany, oral presentation, https://doi.org/10.5281/ZENODO.15735778.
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
        '`variant="legacy"` looks like an ordinary DokuWiki bullet list - the same bullets, indent and line height - with a little more room between entries by default (`density="comfortable"`). Set `density="compact"` to match a plain list exactly, so a page can move from a plain list to the bibliography without a visible change.',
      markup: `<met bibliography label="References" variant="legacy">
${KOTSCHE}
${FRECH}
</met>`,
    },
    {
      id: "gallery",
      title: "All variants",
      description:
        "The four looks side by side with the same two entries and default settings.",
      markup: GALLERY,
    },
    {
      id: "legacy-tuned",
      title: "Legacy, tuned",
      description:
        "Every spacing knob takes a preset or an exact value: here square markers, a 1.5em indent, 6px between entries, body-size text, relaxed leading and the DOI/BibTeX actions shown.",
      markup: `<met bibliography label="References" variant="legacy" marker="square" indent="1.5em" gap="6" size="md" leading="relaxed" actions="always">
${KOTSCHE}
${FRECH}
</met>`,
    },
    {
      id: "soft-radius",
      title: "Soft panel, custom corners",
      description:
        "The panel follows the site's `--radius-lg` by default; `radius` takes a preset of the site's radius scale or an exact value - here `radius=\"sm\"` with comfortable spacing.",
      markup: `<met bibliography label="References" variant="soft" radius="sm" density="comfortable">
${KOTSCHE}
${VONTERZI}
</met>`,
    },
    {
      id: "cards",
      title: "Cards",
      description:
        "Each entry on its own flat card with a hairline border that lifts softly on hover - suited to a short list of key publications.",
      markup: `<met bibliography label="Key publications" variant="cards" heading-level="3">
${KOTSCHE}
${VONTERZI}
</met>`,
    },
    {
      id: "numbered-list",
      title: "Numbered list, two columns",
      description:
        '`marker="bracket"` numbers the entries [1], [2], ...; `columns="2"` sets a long list in two columns wherever there is room (one column on phones).',
      markup: `<met bibliography label="References" variant="legacy" marker="bracket" columns="2" indent="2.5em">
${GRABOWSKI}
${FRECH}
${KOTSCHE}
${VONTERZI}
</met>`,
    },
    {
      id: "formatting-controls",
      title: "Generated content with a manual override",
      description:
        '`content-source="generated"` formats the metadata even when an authored entry exists; the second reference keeps its authored markup with its own `content-source="manual"`.',
      markup: FORMATTING_CONTROLS,
    },
    {
      id: "presentation",
      title: "Journal and title styles",
      description:
        "`container-style` (`italic`, `plain`, `bold`) and `title-style` (`plain`, `italic`, `quoted`) set how generated entries print the journal and the title. Set them once on the bibliography; a reference can override either.",
      markup: PRESENTATION,
    },
    {
      id: "doi-style",
      title: "DOI styles",
      description:
        "`doi-style` sets how generated entries print the DOI. Every style links to https://doi.org/; only the text changes. `url` (default) prints the full URL, `doi` prints `doi:10.xxxx/...`, `label` prints `DOI: 10.xxxx/...` with the identifier linked, `identifier` prints the bare identifier, `link` prints just the word DOI, and `none` leaves it out. A reference can override the bibliography.",
      markup: DOI_STYLES,
    },
    {
      id: "exports",
      title: "Export formats",
      description:
        "`exports` lists the copy actions each entry offers: `bibtex` (the default), `ris` (EndNote, Zotero, Mendeley) and `csl` (CSL-JSON, for citeproc tools) - or `none`. The formats load only when a reader copies one.",
      markup: `<met bibliography label="References" variant="soft" actions="always" exports="bibtex ris csl">
${KOTSCHE}
</met>`,
    },
    {
      id: "extraction",
      title: "Metadata read from authored entries",
      description:
        'With `extract="auto"`, entries written as text only still give their citations proper labels, previews, DOI actions and search-engine data: authors, year, title, journal, volume, issue, pages and DOI are read from the text, and an attribute you write always wins. An entry that can be rebuilt without loss is shown formatted like a metadata entry; anything the formatter would drop (extra text, links, markup) keeps the authored text.',
      markup: `Specific attenuation improves rain estimates <met cite ref="chen-body">, and <met cite ref="grabowski-body" mode="narrative"> extend piggybacking to double-moment schemes.

<met bibliography label="References" variant="legacy" extract="auto">
${BODY_ONLY}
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
    "One bibliography entry: structured metadata (authors, year, title, DOI, ...) that powers citation labels, previews and search-engine data, plus an optional formatted body - generated from the metadata when omitted.",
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
    {
      id: "event-thesis-dataset",
      title: "Conference talk, thesis and dataset",
      markup: `<met bibliography label="References" extract="auto" exports="bibtex ris csl" actions="always">
<met reference id="talk-muhlbauer">
Mühlbauer, K., 2026: Xradar in Practice: Making Interoperable, Standards-Based Radar Data Exchange Work in an Open-Source Ecosystem. 13th European Conference on Radar in Meteorology and Hydrology (ERAD 2026), 24 – 28 August 2026, Belgrade, Serbia, oral presentation.
</met>
<met reference id="thesis-kocher">
Köcher, G., 2023: Convective cloud microphysical parameterizations in a numerical weather prediction model: an evaluation with polarimetric radar observations. Dissertation, Ludwig-Maximilians-University of Munich, Faculty of Physics, https://doi.org/10.5282/edoc.32170.
</met>
<met reference id="data-visss" version="1.2" processing-level="L1" related-url="https://github.com/maahn/VISSS" related-role="code" related-label="Processing code">
Maahn, M., V. Ettrichrätz, and I. Steinke, 2024: VISSS raw data from SAIL at Gothic [Data set]. Zenodo. https://doi.org/10.5281/zenodo.1234567
</met>
</met>`,
    },
    {
      id: "generated-override",
      title: "Generated override with an authored body",
      markup: `<met bibliography label="References" author-style="initials-first">
${CHEN.replace('id="chen-2021"', 'id="chen-generated" content-source="generated"')}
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
  examples: [
    {
      id: "per-reference-style",
      title: "Overriding the bibliography per entry",
      description:
        "Presentation is inherited from the bibliography; any reference can override it - here one entry keeps an upright journal and quotes its title.",
      markup: `<met bibliography label="References" variant="plain">
${VONTERZI}
${FRECH.replace('id="frech-2017"', 'id="frech-2017-styled" content-source="generated" container-style="plain" title-style="quoted"')}
</met>`,
    },
    {
      id: "extract-strict",
      title: "Extraction with authored corrections",
      description:
        'An authored attribute always wins over extracted text: here `author-short` is written explicitly and the rest is read from the entry. With `extract="strict"`, a conflict between the two is reported in the browser console for the page author.',
      markup: `Cited as <met cite ref="chen-strict">.

<met bibliography label="References" variant="legacy">
<met reference id="chen-strict" extract="strict" author-short="Chen et al.">
Chen, J.-Y., S. Trömel, A. Ryzhkov, C. Simmer, 2021: Assessing the benefits of specific attenuation for quantitative precipitation estimation with a C-band radar network, //Journal of Hydrometeorology//, 22(10), 2617-2631, [[https://doi.org/10.1175/JHM-D-20-0299.1]].
</met>
</met>`,
    },
  ],
};

export const xrefDocs: ComponentDocDescriptor = {
  name: "xref",
  title: "Xref",
  category: "Scientific",
  summary:
    "An inline cross-reference to a figure, table, section or heading on the same page, labelled from the target's own title (Figure 2 / Fig. 2), with a preview for figures, figure grids and tables.",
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
      id: "grid-and-table",
      title: "Reference a figure grid or a table",
      description:
        "A figure grid's preview shows its pictures (the first four) with the shared caption; a table's shows its title and caption.",
      markup: `Compare <met xref target="fig-panels" format="short"> with <met xref target="tab-sites">.

<met figure-grid id="fig-panels" columns="2" title="Figure 4" caption="Reflectivity in the control run and in the seeded run.">
  <met figure src="${sample("radar-1.svg")}" alt="Control run">
  <met figure src="${sample("radar-2.svg")}" alt="Seeded run">
</met>

<met table id="tab-sites" title="Table 1" caption="Radar sites.">
^ Site ^ Band ^
| A | C |
| B | X |
</met>`,
    },
    {
      id: "heading",
      title: "Reference a section",
      description:
        "A heading target is labelled with its own text - every DokuWiki heading already has an id.",
      markup: `==== Methods ====

The retrieval is described in <met xref target="methods">.`,
    },
    {
      id: "custom-text",
      title: "Custom link text",
      description:
        "Set `text` only for other words than the target's title, such as one panel of a figure (`Fig. 3a`).",
      markup: `Details in <met xref target="fig-detail" text="the detail panel">.

<met figure id="fig-detail" src="${sample("radar-5.svg")}" alt="Detail" title="Figure 3" caption="Detail panel." width="300">`,
    },
  ],
};
