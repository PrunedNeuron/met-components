import { sample } from "../sampleAssets";
import type { ComponentDocDescriptor } from "./types";

const SYNOPTIC = sample("synoptic-chart.svg");
const SATELLITE = sample("satellite-view.svg");
const RADAR = (i: 1 | 2 | 3 | 4 | 5 | 6) => sample(`radar-${i}.svg`);

// --- Tabs -------------------------------------------------------------------

const CORSIPP_TABS = `<met tabs label="CORSIPP project reports">
<met tab id="abstract" label="Abstract">
Snowfall plays an important role in the Earth's water cycle, yet the microphysical processes governing riming and aggregation remain poorly constrained by observations.

This project combines in-situ particle imaging with dual-polarization radar to close that gap over two full winter seasons.
</met>
<met tab id="final-report-2026" label="Final Report 2026">
The project is dedicated to understanding riming processes in wintertime precipitation, combining field campaigns with statistical retrievals.

=== Key findings ===
  * Riming efficiency correlates strongly with sub-cloud relative humidity.
  * Aggregate density estimates improved by 30% over the prior parameterization.
</met>
<met tab id="2025" label="2025">
In the second project year, the collected dataset was analyzed statistically, with a focus on riming rate distributions across synoptic regimes.
</met>
<met tab id="2024" label="2024">
In the first project year, in-situ measurements were performed at the primary field site, alongside instrument calibration and validation.
</met>
</met>`;

export const tabsDocs: ComponentDocDescriptor = {
  name: "tabs",
  title: "Tabs",
  category: "Layout & content",
  summary:
    "Organizes long page content - report years, methods and results - into accessible tab panels that stay a readable document without JavaScript.",
  related: ["tab", "project", "text"],
  presets: [
    { id: "corsipp", title: "Project reports", markup: CORSIPP_TABS },
    {
      id: "underline",
      title: "Underline, filled",
      markup: `<met tabs label="Methods" variant="underline" fit="fill">
<met tab id="data" label="Data">
Radar and disdrometer observations from two winter seasons.
</met>
<met tab id="retrieval" label="Retrieval">
A Bayesian retrieval of riming fraction from Doppler spectra.
</met>
<met tab id="validation" label="Validation">
Comparison against in-situ particle images.
</met>
</met>`,
    },
    {
      id: "vertical",
      title: "Vertical, manual activation",
      markup: `<met tabs label="Instruments" orientation="vertical" activation="manual" variant="pill">
<met tab id="radar" label="Radar">
W-band cloud radar (LIMRAD94).
</met>
<met tab id="lidar" label="Lidar">
Polarization lidar for liquid layer detection.
</met>
<met tab id="imager" label="Particle imager">
VISSS video in-situ snowfall sensor.
</met>
</met>`,
    },
    {
      id: "disabled",
      title: "With a disabled tab",
      markup: `<met tabs label="Report years">
<met tab id="y2024" label="2024">
First project year.
</met>
<met tab id="y2025" label="2025">
Second project year.
</met>
<met tab id="y2026" label="2026 (pending)" disabled>
Not yet published.
</met>
</met>`,
    },
  ],
  quickStart: {
    id: "quick-start",
    title: "Two tabs",
    markup: `<met tabs label="Results">
<met tab id="summary" label="Summary">
The main findings in one paragraph.
</met>
<met tab id="details" label="Details">
Methods, data and caveats.
</met>
</met>`,
  },
  examples: [
    {
      id: "rich-panels",
      title: "Components inside panels",
      description:
        "Panels hold ordinary DokuWiki flow content - paragraphs, lists, headings - and any met-component, including figures and grids.",
      markup: `<met tabs label="Case study">
<met tab id="overview" label="Overview">
A deepening low crossed the North Sea on 12 January.

<met figure src="${SYNOPTIC}" alt="Surface analysis" caption="00 UTC analysis." width="420">

</met>
<met tab id="panels" label="Panels">
<met figure-grid columns="2">
  <met figure src="${RADAR(1)}" alt="Reflectivity" title="(a)">
  <met figure src="${RADAR(4)}" alt="Differential reflectivity" title="(b)">
</met>
</met>
</met>`,
    },
    {
      id: "overflow-wrap",
      title: "Many tabs: wrap instead of scroll",
      markup: `<met tabs label="Months" overflow="wrap" density="compact">
<met tab id="jan" label="January">
Cold-air outbreak.
</met>
<met tab id="feb" label="February">
Lake-effect snow.
</met>
<met tab id="mar" label="March">
Thaw and melting layer.
</met>
<met tab id="apr" label="April">
Convective showers.
</met>
<met tab id="may" label="May">
First thunderstorms.
</met>
<met tab id="jun" label="June">
Supercell season.
</met>
</met>`,
    },
  ],
  childTemplates: {
    tab: (i) =>
      `<met tab id="tab-${i + 1}" label="Tab ${i + 1}">\nPanel ${i + 1} content.\n</met>`,
  },
};

export const tabDocs: ComponentDocDescriptor = {
  name: "tab",
  title: "Tab",
  category: "Layout & content",
  contextOf: "tabs",
  summary:
    "One panel of a <met tabs> container. Its label becomes the tab button; its body is ordinary DokuWiki content, shown under a heading when JavaScript is unavailable.",
  related: ["tabs"],
  presets: [
    {
      id: "in-tabs",
      title: "Tab inside tabs",
      markup: `<met tabs label="Tab demo">
<met tab id="first" label="First tab">
Each tab needs a unique **id** (used for deep links like #first) and a **label**.
</met>
<met tab id="second" label="Second tab">
A second panel.
</met>
</met>`,
    },
  ],
  quickStart: {
    id: "quick-start",
    title: "A tab",
    markup: `<met tabs label="Example">
<met tab id="summary" label="Summary">
Panel content.
</met>
</met>`,
  },
  examples: [],
};

// --- Text -------------------------------------------------------------------

export const textDocs: ComponentDocDescriptor = {
  name: "text",
  title: "Text",
  category: "Layout & content",
  summary:
    "Typographic control for a run of DokuWiki content - justified or aligned paragraphs, balanced headings, letter case - without any custom styling.",
  related: ["project", "tabs"],
  presets: [
    {
      id: "justified",
      title: "Justified prose",
      markup: `<met text justify wrap="pretty">
Snowfall plays an important role in the Earth's water cycle, especially in orographically complex regions. However, snowfall in these regions is still poorly understood and subject to many uncertainties, from the microphysics of riming to the dynamics of the boundary layer.
</met>`,
    },
    {
      id: "centered",
      title: "Centered, balanced",
      markup: `<met text align="center" wrap="balance">
A short centered statement whose lines are balanced to similar lengths.
</met>`,
    },
    {
      id: "uppercase",
      title: "Upper case",
      markup: `<met text case="upper">
Field campaign 2025
</met>`,
    },
  ],
  quickStart: {
    id: "quick-start",
    title: "Justified paragraph",
    markup: `<met text justify>
A paragraph set in justified type.
</met>`,
  },
  examples: [
    {
      id: "title-case",
      title: "Title case",
      markup: `<met text case="title">
secondary ice production in mixed-phase clouds
</met>`,
    },
  ],
};

// --- Project ----------------------------------------------------------------

const PROJECT_BODY = `====== Orography-influenced riming and secondary ice production (CORSIPP) ======
**Project based at:** University of Leipzig · **Project team:** Anton Kötsche (PhD Student), Isabelle Steinke (PostDoc), Veronika Ettrichrätz (PostDoc), Heike Kalesse-Los (PI), Maximilian Maahn (PI)

<met tabs label="CORSIPP report years">
<met tab id="abstract" label="Abstract">
<met text justify wrap="pretty">
Snowfall plays an important role in the Earth's water cycle, especially in orographically complex regions. CORSIPP asks which processes influence snowfall formation and snowfall rates in complex terrain, and which microphysical processes dominate precipitation formation.
</met>

<met figure src="${SATELLITE}" alt="Experiment site" caption="The main experiment site in the Rocky Mountains." width="640">

</met>
<met tab id="y2025" label="2025">
Polarimetric radars provide variables like the specific differential phase to detect fingerprints of dendritic growth and secondary ice production.
</met>
</met>`;

export const projectDocs: ComponentDocDescriptor = {
  name: "project",
  title: "Project",
  category: "Layout & content",
  summary:
    "The page shell for a research project: a readable article or a card, sized and styled with tokens, wrapping ordinary DokuWiki content and components.",
  related: ["tabs", "text", "card-grid"],
  presets: [
    {
      id: "article",
      title: "Article",
      markup: `<met project>\n${PROJECT_BODY}\n</met>`,
    },
    {
      id: "box",
      title: "Box layout",
      markup: `<met project layout="box" width="reading" shadow="medium" padding="md">
===== Project summary =====
A compact project card with medium shadow and comfortable padding.
</met>`,
    },
    {
      id: "plain",
      title: "Plain, full width",
      markup: `<met project variant="plain" width="full" border="none" shadow="none">
A borderless, full-width shell for wide content.
</met>`,
    },
  ],
  quickStart: {
    id: "quick-start",
    title: "A project page",
    markup: `<met project width="reading">
===== Project title =====
Intro paragraph for the project.
</met>`,
  },
  examples: [
    {
      id: "custom-width",
      title: "Exact maximum width",
      markup: `<met project max-width="720" background="accent-soft" radius="md">
A shell capped at 720 px on an accent-tinted background.
</met>`,
    },
  ],
};

// --- Cards ------------------------------------------------------------------

const RESEARCH_STAYS: [string, string, string, string, string, string][] = [
  [
    "Paul Ockenfuß",
    "Ludwig-Maximilians-University of Munich (LMU)",
    "University of Helsinki, Finland",
    "21.09.2025 – 19.10.2025",
    "2025-09-21",
    "excursions:university_of_helsinki_research_stay",
  ],
  [
    "Dr. Martin Radenz",
    "Leibniz Institute for Tropospheric Research (TROPOS)",
    "Ludwig-Maximilians-University of Munich (LMU), Germany",
    "13.07.2026 – 24.07.2026",
    "2026-07-13",
    "excursions:lmu_martin_radenz",
  ],
  [
    "Junghwa Lee",
    "Leibniz Institute for Tropospheric Research (TROPOS)",
    "Kochi University of Technology, Japan",
    "16.06.2019 – 28.06.2019",
    "2019-06-16",
    "excursions:kochi_university_research_stay",
  ],
  [
    "Dr. Soumi Dutta",
    "University of Cologne",
    "Deutscher Wetterdienst (DWD), Offenbach, Germany",
    "21.10.2024 – 25.10.2024",
    "2024-10-21",
    "excursions:dwd_soumi_dutta",
  ],
  [
    "Anton Kötsche",
    "University of Leipzig",
    "University of Oklahoma, USA",
    "24.10.2023 – 08.11.2023",
    "2023-10-24",
    "excursions:oklahoma_university_research_stay",
  ],
  [
    "Audrey Teisseire",
    "Leibniz Institute for Tropospheric Research (TROPOS)",
    "École Polytechnique Fédérale de Lausanne (EPFL), Switzerland",
    "27.02.2023 – 27.03.2023",
    "2023-02-27",
    "excursions:epfl_research_stay_audrey",
  ],
];

const researchStayCards = RESEARCH_STAYS.map(
  ([name, affiliation, place, period, start, page], i) => `<met card
    image="${RADAR(((i % 6) + 1) as 1)}"
    alt="${name}'s host institution"
    title="${name}"
    subtitle="(${affiliation})"
    href="https://www2.meteo.uni-bonn.de/spp2115/doku.php?id=${page}"
    data-start-date="${start}">
<met card-section variant="metadata" label="Place">
${place}
</met>
<met card-section variant="metadata" label="Time Period">
${period}
</met>
<met card-section variant="metadata" label="Funded by">
PROM Network Funds
</met>
</met>`,
).join("\n");

const REALPEP: [string, string, string, string[], string][] = [
  [
    "P1",
    "Quantitative Precipitation Estimation (QPE)",
    "Physics-based QPE using polarimetric radars and commercial microwave links.",
    [
      "Full exploitation of radar polarimetry",
      "Improved processing of CML data",
    ],
    "projects:QPE",
  ],
  [
    "P2",
    "Quantitative Precipitation Nowcasting (QPN)",
    "Object-based weather analysis and nowcasting.",
    [
      "Extrapolate trends of the cells' velocity, shape, intensity, and size in time",
    ],
    "projects:QPN",
  ],
  [
    "P3",
    "Quantitative Precipitation Forecasting (QPF)",
    "Assimilation of polarimetric information and observation-based nowcasted fields in numerical weather prediction.",
    [
      "Polarimetric moments and radar-derived mixing ratios",
      "Gridded information from 3D composite",
    ],
    "projects:QPF",
  ],
  [
    "P4",
    "Flash Flood Prediction (FFP)",
    "Evaluation of QPE and QPN improvements in a flash flood nowcasting framework with data assimilation.",
    ["Apply a physically based hydrological model"],
    "projects:Hydro",
  ],
];

const realPepCards = REALPEP.map(
  ([id, title, description, objectives, page], i) => `<met card
    image="${RADAR(((i % 6) + 1) as 1)}"
    alt="${title} illustration"
    title="${id}: ${title}"
    href="https://www2.meteo.uni-bonn.de/realpep/doku.php?id=${page}"
    variant="inset"
    background="#eeeeee"
    radius="10">
<met card-section>
${description}
</met>
<met card-section variant="emphasis">
Core objectives:
</met>
<met card-section>
${objectives.map((o) => `  * ${o}`).join("\n")}
</met>
</met>`,
).join("\n");

export const cardGridDocs: ComponentDocDescriptor = {
  name: "card-grid",
  title: "Card grid",
  category: "Layout & content",
  summary:
    "A responsive grid of cards whose sections line up across each row (CSS subgrid), with optional sorting and shared card defaults.",
  related: ["card", "card-section", "figure-grid"],
  controls: {
    cardDefaults: {
      type: "json",
      placeholder: '{"variant": "inset", "radius": 12}',
    },
  },
  presets: [
    {
      id: "research-stays",
      title: "Research stays (sorted by date)",
      markup: `<met card-grid min-card-width="220" gap="24" sort="asc" sort-by="start-date" sort-type="date" card-defaults='{"variant":"flush","imageFit":"fill","radius":14,"hoverEffect":"lift zoom"}'>
${researchStayCards}
</met>`,
    },
    {
      id: "realpep",
      title: "Project overview",
      markup: `<met card-grid min-card-width="300" gap="30" card-defaults='{"titleSize":"1.25rem","hoverEffect":"lift"}'>
${realPepCards}
</met>`,
    },
  ],
  quickStart: {
    id: "quick-start",
    title: "Two cards",
    markup: `<met card-grid min-card-width="240">
<met card image="${RADAR(1)}" alt="Radar site" title="Radar campaign" href="https://example.org/radar">
<met card-section variant="metadata" label="Period">
2024 – 2025
</met>
</met>
<met card image="${RADAR(4)}" alt="Field site" title="Field campaign">
<met card-section variant="metadata" label="Period">
2025
</met>
</met>
</met>`,
  },
  examples: [
    {
      id: "columns-cap",
      title: "At most three columns",
      markup: `<met card-grid columns="3" min-card-width="200" gap="16">
<met card title="Alpha">
<met card-section>
First card.
</met>
</met>
<met card title="Beta">
<met card-section>
Second card.
</met>
</met>
<met card title="Gamma">
<met card-section>
Third card.
</met>
</met>
<met card title="Delta">
<met card-section>
Fourth card wraps to a new row.
</met>
</met>
</met>`,
    },
  ],
  childTemplates: {
    card: (i) =>
      `<met card image="${RADAR(((i % 6) + 1) as 1)}" alt="Card ${i + 1}" title="Card ${i + 1}">\n<met card-section>\nCard ${i + 1} text.\n</met>\n</met>`,
  },
};

export const cardDocs: ComponentDocDescriptor = {
  name: "card",
  title: "Card",
  category: "Layout & content",
  contextOf: "card-grid",
  summary:
    "One card of a card grid: optional image, title, subtitle and link, then stacked card sections. Variants are presets of defaults; every visual prop can override them.",
  related: ["card-grid", "card-section"],
  controls: {
    hoverEffect: { type: "tokens", options: ["lift", "zoom", "glow"] },
  },
  presets: [
    {
      id: "in-grid",
      title: "Card in a grid",
      markup: `<met card-grid min-card-width="260">
<met card image="${SYNOPTIC}" alt="Synoptic chart" title="Winter case study" subtitle="North Sea, January" href="https://example.org/case" variant="inset" hover-effect="lift zoom">
<met card-section variant="metadata" label="Period">
12–14 January
</met>
<met card-section>
A deepening low with **gale-force gusts** along the coast.
</met>
</met>
<met card image="${SATELLITE}" alt="Satellite view" title="Context card" variant="inset">
<met card-section>
A second card for comparison.
</met>
</met>
</met>`,
    },
  ],
  quickStart: {
    id: "quick-start",
    title: "A card",
    markup: `<met card-grid>
<met card image="${RADAR(2)}" alt="Radar image" title="Radar campaign" href="https://example.org/radar">
<met card-section>
Two winters of polarimetric radar observations.
</met>
</met>
</met>`,
  },
  examples: [
    {
      id: "image-error",
      title: "Image that fails to load",
      description:
        "An unreachable image is replaced by a clear message; the card's text stays usable.",
      markup: `<met card-grid min-card-width="240">
<met card image="samples/does-not-exist.svg" alt="Missing image" title="Broken image">
<met card-section>
The image request fails; the card reports it instead of showing a broken icon.
</met>
</met>
</met>`,
    },
    {
      id: "flush-no-image",
      title: "Without an image",
      markup: `<met card-grid min-card-width="240">
<met card title="Text-only card" subtitle="No image" variant="plain">
<met card-section>
Cards work without media; the sections still align across the row.
</met>
</met>
<met card title="Neighbour" variant="plain">
<met card-section>
Second card.
</met>
</met>
</met>`,
    },
  ],
  childTemplates: {
    "card-section": (i) =>
      `<met card-section variant="metadata" label="Label ${i + 1}">\nValue ${i + 1}\n</met>`,
  },
};

export const cardSectionDocs: ComponentDocDescriptor = {
  name: "card-section",
  title: "Card section",
  category: "Layout & content",
  contextOf: "card",
  summary:
    "A stacked section inside a card - free DokuWiki content, a label/value metadata row, or an emphasised line - aligned across a card grid's row.",
  related: ["card", "card-grid"],
  presets: [
    {
      id: "variants",
      title: "Section variants",
      markup: `<met card-grid>
<met card title="Section variants">
<met card-section>
Default sections take //any// DokuWiki content:
  * lists
  * links like [[https://example.org|this one]]
</met>
<met card-section variant="metadata" label="Place" label-width="7rem">
Leipzig, Germany
</met>
<met card-section variant="emphasis">
An emphasised line.
</met>
</met>
</met>`,
    },
  ],
  quickStart: {
    id: "quick-start",
    title: "Metadata section",
    markup: `<met card-grid>
<met card title="Field site">
<met card-section variant="metadata" label="Place">
Rocky Mountain Biological Lab
</met>
</met>
</met>`,
  },
  examples: [
    {
      id: "label-right",
      title: "Right-aligned labels",
      markup: `<met card-grid>
<met card title="Instrument">
<met card-section variant="metadata" label="Type" label-align="right">
W-band radar
</met>
<met card-section variant="metadata" label="Range" label-align="right">
15 km
</met>
</met>
</met>`,
    },
  ],
};
