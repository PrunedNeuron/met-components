import { sample } from "../sampleAssets";
import type { ComponentDocDescriptor } from "./types";

const SYNOPTIC = sample("synoptic-chart.svg");
const SATELLITE = sample("satellite-view.svg");
const PARTNER_LOGO = sample("partner-logo.svg");
const FUNDER_LOGO = sample("funder-logo.svg");
const RADAR = (i: 1 | 2 | 3 | 4 | 5 | 6) => sample(`radar-${i}.svg`);

// --- Tabs -------------------------------------------------------------------

// Long enough to scroll in a window of its own.
const LONG_REPORT_TABS = `<met tabs label="Final report">
<met tab id="stk-report" label="Report">
==== 1. Introduction ====
Snowfall plays an important role in the Earth's water cycle, especially in orographically complex regions. The processes that turn cloud droplets into falling snow remain poorly constrained by observations.

==== 2. Methods ====
Polarimetric radar variables like the specific differential phase reveal fingerprints of dendritic growth. A video in situ snowfall sensor next to the radar images every particle that reaches the ground.

==== 3. Results ====
Riming rates differ systematically between synoptic regimes and are linked to orographic lifting. Splinters produced by fragmentation were found most often between −15 °C and −20 °C.

The strongest signals followed the passage of cold fronts, when turbulence near the ridge kept supercooled droplets aloft for longer.

==== 4. Conclusions ====
Combining in-situ imaging with radar retrievals closes the observational gap in complex terrain, and gives the retrieval a measured particle shape instead of an assumed one.
</met>
<met tab id="stk-data" label="Data">
All profiles are published with quality flags for each of the two winter seasons.
</met>
<met tab id="stk-appendix" label="Appendix">
Instrument calibration details.
</met>
</met>`;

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
  wide: true,
  category: "Layout & content",
  summary:
    "Organizes long page content - report years, methods and results - into accessible tab panels that stay a readable document without JavaScript.",
  related: ["tab", "project", "text"],
  controls: { accent: { type: "color" } },
  shownIn: {
    sticky: "long-report",
    stickyVariant: "long-report",
    scrollOnChange: "long-report",
  },
  presets: [
    { id: "corsipp", title: "Project reports", markup: CORSIPP_TABS },
    {
      id: "long-report",
      title: "Sticky (long report)",
      window: { width: 760, height: 380, scroll: true },
      markup: LONG_REPORT_TABS,
    },
    {
      id: "segmented",
      title: "Segmented control",
      markup: `<met tabs label="Data products" variant="segmented" align="center">
<met tab id="seg-level1" label="Level 1">
Calibrated radar moments at native resolution.
</met>
<met tab id="seg-level2" label="Level 2">
Hydrometeor classification and riming fraction.
</met>
<met tab id="seg-level3" label="Level 3">
Gridded, quality-controlled seasonal composites.
</met>
</met>`,
    },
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
      id: "enclosed",
      title: "Enclosed (folder) tabs",
      description:
        "The open tab joins the panel below it, like a folder or browser tab - a familiar look for dense reference pages.",
      markup: `<met tabs label="Instrument specifications" variant="enclosed">
<met tab id="enc-radar" label="Cloud radar">
94 GHz FMCW Doppler radar, 30 m range resolution, 2 s temporal resolution.
</met>
<met tab id="enc-lidar" label="Lidar">
Polarization lidar at 532 nm with a depolarization channel.
</met>
<met tab id="enc-mrr" label="Micro rain radar">
24 GHz vertically pointing profiler for precipitation.
</met>
</met>`,
    },
    {
      id: "solid-accent",
      title: "Solid tabs with a custom accent",
      description:
        '`variant="solid"` fills the active tab; `accent` recolors only this tab strip (here teal), deriving accessible shades for text, fill and focus ring.',
      markup: `<met tabs label="Campaign sites" variant="solid" accent="#0f766e">
<met tab id="sol-alps" label="Alps">
Schneefernerhaus, 2650 m above sea level.
</met>
<met tab id="sol-rockies" label="Rocky Mountains">
Gothic, Colorado, in the East River watershed.
</met>
<met tab id="sol-arctic" label="Arctic">
Ny-Ålesund, Svalbard.
</met>
</met>`,
    },
    {
      id: "overline",
      title: "Overline indicator, no divider",
      description:
        'An accent bar on the active tab\'s top edge, with `divider="false"` for a lighter strip.',
      markup: `<met tabs label="Analysis steps" variant="overline" divider="false">
<met tab id="ovl-collect" label="Collect">
Gather radar, lidar and in-situ observations.
</met>
<met tab id="ovl-match" label="Match">
Co-locate the measurements in time and height.
</met>
<met tab id="ovl-retrieve" label="Retrieve">
Estimate riming fraction and particle size distribution.
</met>
</met>`,
    },
    {
      id: "glass",
      title: "Glass tabs on a tinted surface",
      description:
        "A frosted, translucent track - most effective over a tinted, gradient or image background, such as a tinted project card.",
      markup: `<met project variant="tinted" layout="box" padding="md">
<met tabs label="Seasons" variant="glass" align="center">
<met tab id="gls-winter" label="Winter">
Riming and secondary ice production dominate.
</met>
<met tab id="gls-spring" label="Spring">
Melting layers and mixed-phase showers.
</met>
</met>
</met>`,
    },
    {
      id: "badges",
      title: "Badges and hints",
      description:
        "A `badge` adds a small chip after a tab's label (it is read as part of the tab's name); a `hint` becomes the tab's tooltip and accessible description.",
      markup: `<met tabs label="Publications" size="lg">
<met tab id="bdg-papers" label="Papers" badge="12" hint="Peer-reviewed journal articles">
Twelve peer-reviewed articles since 2021.
</met>
<met tab id="bdg-data" label="Datasets" badge="4">
Four datasets published with DOIs.
</met>
<met tab id="bdg-talks" label="Talks" badge="New" hint="Added this month">
Conference presentations and invited talks.
</met>
</met>`,
    },
    {
      id: "sticky",
      title: "Sticky navigation for long panels",
      description:
        'The tabs stay reachable while a long panel is read - this is the default (`sticky="always"`). Once the strip has scrolled away, a compact docked bar with the same tabs slides in below the site header and slides away again at the top. Press "Play scroll", or scroll the window yourself and switch tabs from the bar. "Edit in builder" lets you try `sticky`, `sticky-variant` and `scroll-on-change` on it.',
      window: { width: 760, height: 380, scroll: true },
      markup: LONG_REPORT_TABS,
    },
    {
      id: "short-label",
      title: "Shorter labels on a phone",
      description:
        "Below 640px of strip width a tab shows its `short-label`, so all four fit on this phone-sized window; without it the strip scrolls. Screen readers hear the full label either way.",
      window: { width: 360, height: 220 },
      markup: `<met tabs label="Subprojects">
<met tab id="sl-qpe" label="P1: Precipitation estimation" short-label="P1">
Quantitative precipitation estimation with polarimetric radars.
</met>
<met tab id="sl-qpn" label="P2: Nowcasting" short-label="P2">
Object-based nowcasting.
</met>
<met tab id="sl-qpf" label="P3: Forecasting" short-label="P3">
Assimilation of polarimetric information.
</met>
<met tab id="sl-ffp" label="P4: Flash floods" short-label="P4">
Hydrological modelling.
</met>
</met>`,
    },
    {
      id: "sticky-none",
      title: "Not sticky",
      description:
        '`sticky="none"`: the strip scrolls away and no bar takes its place. For short panels, or tabs inside another sticky layout.',
      window: { width: 760, height: 380, scroll: true },
      markup: LONG_REPORT_TABS.replace(
        "<met tabs ",
        '<met tabs sticky="none" ',
      ).replaceAll('id="stk-', 'id="nst-'),
    },
    {
      id: "overflow-menu",
      title: 'Many tabs: a "More" menu',
      description:
        '`overflow="menu"`: the strip still scrolls, and while it overflows a "More" button lists every tab - a native popover, keyboard navigable, closed by Esc or a click outside. Narrow the preview to see it.',
      markup: `<met tabs label="Campaign years" overflow="menu">
<met tab id="om-2019" label="Campaign 2019">
First deployment.
</met>
<met tab id="om-2020" label="Campaign 2020">
Instrument upgrade.
</met>
<met tab id="om-2021" label="Campaign 2021">
Second winter season.
</met>
<met tab id="om-2022" label="Campaign 2022">
Joint campaign.
</met>
<met tab id="om-2023" label="Campaign 2023">
Synthesis.
</met>
<met tab id="om-2024" label="Campaign 2024">
Final analyses.
</met>
</met>`,
    },
    {
      id: "icons",
      title: "Tabs with icons",
      description:
        "`icon` on a `<met tab>` adds a decorative icon before its label, from a small set named by meaning (`document`, `chart`, `data`, `people`, `calendar`, `book`, ...). The label still carries the meaning; icons are hidden from screen readers.",
      markup: `<met tabs label="Project sections" variant="segmented">
<met tab id="ic-abstract" label="Abstract" icon="document">
What the project is about.
</met>
<met tab id="ic-results" label="Results" icon="chart">
Key results.
</met>
<met tab id="ic-data" label="Data" icon="data">
Published datasets.
</met>
<met tab id="ic-team" label="Team" icon="people">
Who works on it.
</met>
</met>`,
    },
    {
      id: "transition-blur",
      title: "Transition: blur",
      description:
        "Panels enter with the default directional `slide`, or with `fade`, `fade-up`, `scale`, `blur` or `none`. Switch tabs to see `blur`; reduced-motion settings always disable the animation.",
      markup: `<met tabs label="Transition demo" transition="blur" variant="pill">
<met tab id="trn-one" label="One">
The first panel.
</met>
<met tab id="trn-two" label="Two">
The second panel resolves from a soft blur.
</met>
<met tab id="trn-three" label="Three">
And the third.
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
  wide: true,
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
  examples: [
    {
      id: "ignored-vs-disabled",
      title: "Ignored vs. disabled",
      description:
        "`disabled` keeps a tab visible but greyed out; `ignored` leaves it out entirely - no button, no panel, nothing in the page - while its content stays in the source for later.",
      markup: `<met tabs label="Report years">
<met tab id="r2024" label="2024">
First project year.
</met>
<met tab id="r2025" label="2025">
Second project year.
</met>
<met tab id="r2026" label="2026 (pending)" disabled>
Shown in the strip, but not selectable yet.
</met>
<met tab id="r2027" label="2027 draft" ignored>
Draft notes for next year - not shown anywhere until \`ignored\` is removed.
</met>
</met>`,
    },
    {
      id: "badge-hint",
      title: "Badge and hint",
      description:
        "`badge` shows a short count or status after the label; `hint` adds a tooltip and an accessible description. Neither changes the panel or its no-JavaScript heading.",
      markup: `<met tabs label="Review queue">
<met tab id="open" label="Open" badge="7" hint="Waiting for a first review">
Seven submissions waiting for review.
</met>
<met tab id="done" label="Done">
Completed reviews.
</met>
</met>`,
    },
  ],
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
      markup: `<met text justify>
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
    {
      id: "eyebrow-display",
      title: "Eyebrow and display",
      markup: `<met text variant="eyebrow">
Field campaign 2025
</met>
<met text variant="display">
Riming in complex terrain
</met>
<met text variant="lead">
Two winters of radar, lidar and in-situ observations in the Rocky Mountains.
</met>`,
    },
    {
      id: "typography",
      title: "Typography controls",
      markup: `<met text size="lg" weight="semibold" tracking="tight" leading="snug" tone="accent">
Secondary ice production in mixed-phase clouds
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
    {
      id: "justify-pretty",
      title: "Justified text wraps prettily by default",
      description:
        "`justify` alone also sets `text-wrap: pretty` - no stranded last word, more even lines. Add `wrap` to choose another value; non-justified text is left alone.",
      markup: `<met text justify hyphens="auto">
Polarimetric radar variables such as the specific differential phase provide fingerprints of dendritic growth and secondary ice production, and dual-frequency ratios constrain particle size and riming degree.
</met>`,
    },
    {
      id: "justify-smart",
      title: "Smart justification",
      description:
        'Justified text spares lists, headings and figure captions, and falls back to ragged text in a narrow column. `justify-min` sets that width; `justify-scope="all"` justifies everything.',
      markup: `<met text justify justify-min="lg">
The project focuses on secondary ice production, especially in connection with riming processes, and analyses the influence of turbulence and frontal systems.
  * A list item stays start-aligned.
  * So does this one, even though it is long enough to wrap onto a second line.
</met>`,
    },
    {
      id: "lead",
      title: "Lead paragraph",
      markup: `<met text variant="lead">
CORSIPP asks which processes control snowfall formation in complex terrain, combining field campaigns with statistical retrievals.
</met>`,
    },
    {
      id: "subtitle-caption",
      title: "Subtitle and caption",
      markup: `<met text variant="subtitle">
A DFG priority programme project, 2023-2026
</met>
<met text variant="caption">
Funded by the German Research Foundation (DFG) - project number 123456789.
</met>`,
    },
    {
      id: "quote",
      title: "Quotation",
      description:
        "Rendered as a real `<blockquote>`, the markup search engines and screen readers recognise as a quotation.",
      markup: `<met text variant="quote">
Snowfall in mountainous regions remains one of the least constrained parts of the water cycle.
</met>`,
    },
    {
      id: "pullquote",
      title: "Pull quote with its source",
      description:
        "`cite` adds a `<figcaption><cite>` under the `<blockquote>`, tying the quotation to its source.",
      markup: `<met text variant="pullquote" cite="CORSIPP final report, 2026">
Riming, not deposition, controls how much snow reaches the valley floor.
</met>`,
    },
    {
      id: "semantic-heading",
      title: "A styled, real heading",
      description:
        "`heading-level` makes the text a real heading (with a section id and a table-of-contents entry), while the variant sets its look - display type that is the page's H1 for search engines.",
      markup: `<met text variant="display" heading-level="1">
Orography-influenced riming
</met>
<met text variant="kicker">
Field campaign 2025
</met>
<met text variant="title" as="h2">
Instruments and sites
</met>`,
    },
    {
      id: "highlight-callout",
      title: "Highlight, fine print and a callout",
      markup: `<met text variant="highlight">
The 2025 dataset is now public.
</met>
<met text variant="callout" tone="warning">
Radar data before March 2024 use the old calibration.
</met>
<met text variant="small">
Funded by the German Research Foundation (DFG).
</met>`,
    },
    {
      id: "measure",
      title: "Comfortable line length",
      description:
        "`measure` caps lines at a readable length on wide screens; the box shrinks, nothing is cut.",
      markup: `<met text measure="reading" justify>
Winter storms crossing the Rocky Mountains are lifted over steep terrain, where supercooled droplets freeze onto falling snow crystals. This riming process changes particle mass and fall speed and, ultimately, how much snow reaches the ground on either side of the ridge.
</met>`,
    },
    {
      id: "dropcap",
      title: "Drop cap",
      markup: `<met text dropcap font="serif" leading="relaxed">
Winter storms crossing the Rocky Mountains are lifted over steep terrain, where supercooled droplets freeze onto falling snow crystals. This riming process changes particle mass and fall speed and, ultimately, how much snow reaches the ground on either side of the ridge.
</met>`,
    },
    {
      id: "columns",
      title: "Two-column prose",
      description:
        "Each column is at least 18rem wide, so narrow screens fall back to a single column automatically.",
      markup: `<met text columns="2" justify>
The field campaign combined a W-band cloud radar, a polarization lidar and a video disdrometer at a single site, sampling every snowfall event over two winters. Instruments were cross-calibrated before and after each season.

The resulting dataset links radar fingerprints to in-situ particle images, enabling statistical retrievals of riming fraction across synoptic regimes and orographic forcing.
</met>`,
    },
    {
      id: "lines",
      title: "Clamp to two lines",
      description:
        "A visual clamp for teasers: the full text stays in the page for search engines and screen readers.",
      markup: `<met text lines="2">
The project combines in-situ particle imaging with dual-polarization radar to close the observational gap over two full winter seasons, delivering the first statistically robust riming climatology for complex terrain and a validated retrieval chain for operational radars.
</met>`,
    },
    {
      id: "numeric",
      title: "Tabular figures and small caps",
      markup: `<met text numeric="tabular" font="mono" size="sm">
Season 2024: 1,284 profiles · 311.7 h of snowfall
Season 2025: 1,096 profiles · 287.4 h of snowfall
</met>
<met text caps="small" tracking="wide">
Leipzig Institute for Meteorology
</met>`,
    },
  ],
};

// --- Project sections -------------------------------------------------------

// The production header of an SPP 2115 project page, in shape: an h2
// title, the "Project by" line with the bold institution, and the people
// line of researcher links with their roles. Production links are wiki
// links (`[[:researchers#...|Name (Role)]]`), which the browser preview
// cannot resolve - absolute links stand in for them here.
const PRODUCTION_HEADER = `<met project-header>
===== A seamless column of precipitation processes (HydroColumn) =====
Project by \\\\
**Deutscher Wetterdienst (DWD), Phase 2**

DWD: [[https://www.spp2115.de/researchers#mathiasgergely|Mathias Gergely (PostDoc)]] and [[https://www.spp2115.de/researchers#michaelfrech|Michael Frech (PI)]]
</met>`;

const SECTION_HEADER = `<met project-header>
===== Orography-influenced riming and secondary ice production (CORSIPP) =====
Project based at \\\\
**University of Leipzig, Phase 2**

University of Leipzig: Anton Kötsche (PhD Student), Heike Kalesse-Los (PI) and Maximilian Maahn (PI)
</met>`;

const SECTION_BODY = `<met project-body justify>
Snowfall plays an important role in the Earth's water cycle, especially in orographically complex regions. CORSIPP aims to answer the following questions:
  * Which processes influence snowfall formation and snowfall rates in complex terrain?
  * Which microphysical processes dominate precipitation formation?

The project focuses on secondary ice production, especially in connection with riming processes, and analyses the influence of turbulence and frontal systems on the precipitation that reaches the ground.

<met figure src="${SATELLITE}" alt="Experiment site" title="Figure 1" caption="Google Earth view of the main experiment site in the Rocky Mountains, showing the W-band radar and the in-situ snowfall camera." caption-align="justify" width="640">

</met>`;

const REPORT_REFERENCES = `  * Kötsche, A., M. Maahn, V. Ettrichrätz, and H. Kalesse-Los, 2026: Snow microphysical processes in orographic turbulence revealed by cloud radar and in situ snowfall camera observations, Atmospheric Chemistry and Physics, 26(4), 3277–3297, [[https://doi.org/10.5194/acp-26-3277-2026]].
  * Maahn, M., D. Moisseev, I. Steinke, N. Maherndl, and M. D. Shupe, 2024: Introducing the Video In Situ Snowfall Sensor (VISSS), Atmos. Meas. Tech., 17, 899–919, [[https://doi.org/10.5194/amt-17-899-2024]].`;

/** The same entries, each with the id its citations use. */
const [KOTSCHE_ENTRY, MAAHN_ENTRY] = REPORT_REFERENCES.split("\n").map(
  (item, i) =>
    `<met reference id="${i === 0 ? "kotsche-2026" : "maahn-2024"}">\n${item.slice(4)}\n</met>`,
);
const REPORT_ENTRIES = `${KOTSCHE_ENTRY}\n\n${MAAHN_ENTRY}`;

const SECTION_REFERENCES_LIST = `<met project-references>
${REPORT_REFERENCES}
</met>`;

const SECTION_REFERENCES_BIBLIOGRAPHY = `<met project-references>
<met bibliography label="References" variant="legacy" numbered="false">
<met reference id="kotsche-2026" doi="10.5194/acp-26-3277-2026">
Kötsche, A., M. Maahn, V. Ettrichrätz, and H. Kalesse-Los, 2026: Snow microphysical processes in orographic turbulence revealed by cloud radar and in situ snowfall camera observations, Atmospheric Chemistry and Physics, 26(4), 3277–3297.
</met>
<met reference id="maahn-2024" doi="10.5194/amt-17-899-2024">
Maahn, M., D. Moisseev, I. Steinke, N. Maherndl, and M. D. Shupe, 2024: Introducing the Video In Situ Snowfall Sensor (VISSS), Atmos. Meas. Tech., 17, 899–919.
</met>
</met>
</met>`;

export const projectHeaderDocs: ComponentDocDescriptor = {
  name: "project-header",
  title: "Project header",
  wide: true,
  category: "Layout & content",
  summary:
    "The title region of a project page - the heading, affiliation and people lines - kept start-aligned and readable at every screen size.",
  related: ["project", "project-section", "tabs"],
  presets: [
    {
      id: "header",
      title: "Project header",
      markup: `<met project layout="box" padding="md">\n${SECTION_HEADER}\n</met>`,
    },
    {
      id: "production",
      title: "Production page header",
      markup: `<met project preset="page">
${PRODUCTION_HEADER}
</met>`,
    },
    {
      id: "banner",
      title: "Banner with eyebrow",
      markup: `<met project preset="page">
${PRODUCTION_HEADER.replace("<met project-header>", '<met project-header variant="banner" eyebrow="SPP 2115 · Phase 2">')}
</met>`,
    },
    {
      id: "card-chips",
      title: "Card with people chips",
      markup: `<met project preset="page">
${PRODUCTION_HEADER.replace("<met project-header>", '<met project-header variant="card" meta-style="chips">')}
</met>`,
    },
    {
      id: "accent",
      title: "Accent bar",
      markup: `<met project preset="page">
${PRODUCTION_HEADER.replace("<met project-header>", '<met project-header variant="accent" meta-style="muted">')}
</met>`,
    },
    {
      id: "hero",
      title: "Hero",
      markup: `<met project preset="page">
${PRODUCTION_HEADER.replace("<met project-header>", '<met project-header variant="hero" eyebrow="SPP 2115 PROM" title-size="xl">')}
</met>`,
    },
    {
      id: "split",
      title: "Split: title beside the details",
      markup: `<met project preset="page">
${PRODUCTION_HEADER.replace("<met project-header>", '<met project-header variant="split" divider>')}
</met>`,
    },
    {
      id: "minimal",
      title: "Minimal",
      markup: `<met project preset="page">
${PRODUCTION_HEADER.replace("<met project-header>", '<met project-header variant="minimal" title-size="sm">')}
</met>`,
    },
    {
      id: "centered-divider",
      title: "Centered, with divider",
      markup: `<met project layout="box" padding="md">
<met project-header align="center" divider>
===== Physics-based precipitation estimation =====
Joint project between **University of Bonn** and **Karlsruhe Institute of Technology**
</met>
The project body follows the divider.
</met>`,
    },
  ],
  quickStart: {
    id: "quick-start",
    title: "Header in a project",
    markup: `<met project layout="box" padding="md">
<met project-header>
===== Project title =====
Project based at **University of Leipzig**
</met>
</met>`,
  },
  examples: [],
};

export const projectSectionDocs: ComponentDocDescriptor = {
  name: "project-section",
  replacedBy: { label: "heading" },
  title: "Project section",
  wide: true,
  category: "Layout & content",
  summary:
    "One section of a project page - prose, references, a summary, notes, an aside or an appendix - with an optional real heading, a surface, and collapsing that keeps every word findable and crawlable.",
  related: ["project", "project-header", "project-body", "project-references"],
  presets: [
    {
      id: "prose",
      title: "Prose (justified)",
      markup: `<met project layout="box" padding="md">
<met project-section justify>
Polarimetric radar variables are sensitive to particle shape, size, and concentration and can provide insight into snow microphysical processes such as riming, aggregation, and secondary ice production.
</met>
</met>`,
    },
    {
      id: "summary-card",
      title: "Summary card with heading",
      markup: `<met project layout="box" padding="md">
<met project-section kind="summary" heading="Key findings" surface="card">
  * Riming efficiency correlates strongly with sub-cloud relative humidity.
  * Aggregate density estimates improved by 30% over the prior parameterization.
</met>
</met>`,
    },
    {
      id: "references",
      title: "References",
      markup: `<met project layout="box" padding="md">
<met project-section kind="references" heading="References">
  * Kötsche, A., M. Maahn, V. Ettrichrätz, and H. Kalesse-Los, 2026: Snow microphysical processes in orographic turbulence revealed by cloud radar and in situ snowfall camera observations, Atmospheric Chemistry and Physics, 26(4), 3277–3297, [[https://doi.org/10.5194/acp-26-3277-2026]].
  * Maahn, M., D. Moisseev, I. Steinke, N. Maherndl, and M. D. Shupe, 2024: Introducing the Video In Situ Snowfall Sensor (VISSS), Atmos. Meas. Tech., 17, 899–919, [[https://doi.org/10.5194/amt-17-899-2024]].
</met>
</met>`,
    },
  ],
  quickStart: {
    id: "quick-start",
    title: "A section with a heading",
    markup: `<met project-section heading="Motivation">
Snowfall plays an important role in the Earth's water cycle.
</met>`,
  },
  examples: [
    {
      id: "collapsible-references",
      title: "Collapsible, numbered references",
      description:
        '`collapsible` adds a toggle to the heading; `open="false"` starts it closed. Closed content stays in the page (`hidden="until-found"`), so find-in-page and search engines still see every reference. `numbered` numbers a plain list.',
      markup: `<met project-section kind="references" heading="Publications" collapsible open="false" numbered>
  * Kötsche, A., et al., 2026: Snow microphysical processes in orographic turbulence, ACP, 26(4), 3277–3297, [[https://doi.org/10.5194/acp-26-3277-2026]].
  * Maahn, M., et al., 2024: Introducing the Video In Situ Snowfall Sensor (VISSS), AMT, 17, 899–919, [[https://doi.org/10.5194/amt-17-899-2024]].
</met>`,
    },
    {
      id: "notes-subtle",
      title: "Notes on a subtle surface",
      markup: `<met project-section kind="notes" surface="subtle" size="sm" label="Data availability">
All data are available on request from the project team.
</met>`,
    },
    {
      id: "aside-rule",
      title: "Aside with a rule",
      markup: `<met project-section kind="aside" surface="rule" heading="Related projects" heading-level="4">
See also [[https://www.spp2115.de/projects/corsipp|CORSIPP]] for riming in complex terrain.
</met>`,
    },
    {
      id: "appendix",
      title: "Appendix",
      markup: `<met project-section kind="appendix" heading="Instrument details" collapsible open="false">
The W-band radar operated at 94 GHz with a range resolution of 30 m.
</met>`,
    },
  ],
};

export const projectBodyDocs: ComponentDocDescriptor = {
  name: "project-body",
  replacedBy: { label: "heading" },
  title: "Project body",
  wide: true,
  category: "Layout & content",
  summary:
    "The prose region of a project page: any DokuWiki content, with smart justification that spares lists and captions and falls back to ragged text on phones.",
  related: ["project-section", "project", "project-header", "text"],
  presets: [
    {
      id: "justified",
      title: "Justified body",
      markup: `<met project layout="box" padding="md">\n${SECTION_BODY}\n</met>`,
    },
    {
      id: "reading",
      title: "Reading measure, hyphenated",
      markup: `<met project layout="box" padding="md" width="wide">
<met project-body justify hyphens="auto" measure="reading">
Polarimetric radar variables are sensitive to particle shape, size, and concentration and can provide insight into snow microphysical processes such as riming, aggregation, and secondary ice production. Their interpretation remains uncertain due to limited in situ validation, which this project addresses with collocated camera observations.
</met>
</met>`,
    },
  ],
  quickStart: {
    id: "quick-start",
    title: "Justified project body",
    markup: `<met project layout="box" padding="md">
<met project-body justify>
Body paragraphs are justified on wide screens and left-aligned on phones.
</met>
</met>`,
  },
  examples: [
    {
      id: "justify-all",
      title: "Justify everything, at every width",
      description:
        '`justify-scope="all"` lets lists and captions inherit the justification too, and `justify-min="none"` keeps it on phones - the behavior of a plain `text-align: justify`.',
      markup: `<met project-body justify justify-scope="all" justify-min="none">
A justified paragraph followed by a justified list:
  * The first item of the list, long enough to wrap onto a second line in most columns.
  * A second item.
</met>`,
    },
  ],
};

export const projectReferencesDocs: ComponentDocDescriptor = {
  name: "project-references",
  replacedBy: { label: "heading" },
  title: "Project references",
  wide: true,
  category: "Layout & content",
  summary:
    "The reference list of a project page - a plain DokuWiki list or a bibliography, styled identically, never justified, with DOIs that wrap on phones.",
  related: ["project-section", "project", "bibliography", "reference"],
  presets: [
    {
      id: "list",
      title: "Plain DokuWiki list",
      markup: `<met project layout="box" padding="md">
==== References ====
${SECTION_REFERENCES_LIST}
</met>`,
    },
    {
      id: "bibliography",
      title: "Bibliography",
      markup: `<met project layout="box" padding="md">
==== References ====
${SECTION_REFERENCES_BIBLIOGRAPHY}
</met>`,
    },
  ],
  quickStart: {
    id: "quick-start",
    title: "A reference list",
    markup: `<met project-references>
  * Maahn, M., D. Moisseev, I. Steinke, N. Maherndl, and M. D. Shupe, 2024: Introducing the Video In Situ Snowfall Sensor (VISSS), Atmos. Meas. Tech., 17, 899–919, [[https://doi.org/10.5194/amt-17-899-2024]].
</met>`,
  },
  examples: [
    {
      id: "comfortable",
      title: "Comfortable spacing, body-sized text",
      markup: `<met project-references size="md" density="comfortable">
  * Kötsche, A., M. Maahn, V. Ettrichrätz, and H. Kalesse-Los, 2026: Snow microphysical processes in orographic turbulence revealed by cloud radar and in situ snowfall camera observations, Atmospheric Chemistry and Physics, 26(4), 3277–3297, [[https://doi.org/10.5194/acp-26-3277-2026]].
  * Maahn, M., D. Moisseev, I. Steinke, N. Maherndl, and M. D. Shupe, 2024: Introducing the Video In Situ Snowfall Sensor (VISSS), Atmos. Meas. Tech., 17, 899–919, [[https://doi.org/10.5194/amt-17-899-2024]].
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

// The shape every report page needs: plain text, and nothing around it.
const REPORT_PAGE = `<met project preset="report">

<met project-header>
<met text as="h2">Orography-influenced riming and secondary ice production (CORSIPP)</met>
Project based at \\\\
**University of Leipzig, Phase 2**

University of Leipzig: Anton Kötsche (PhD Student), Heike Kalesse-Los (PI) and Maximilian Maahn (PI)
</met>

<met tabs>
<met tab id="final-report" label="Final report">
Snowfall plays an important role in the Earth's water cycle, especially in orographically complex regions <met cite ref="kotsche-2026">. CORSIPP aims to answer the following questions:
  * Which processes influence snowfall formation and snowfall rates in complex terrain?
  * Which microphysical processes dominate precipitation formation?

=== Observations ===
Every particle was imaged by a video in situ snowfall sensor <met cite ref="maahn-2024" prenote="VISSS,">.

<met figure src="${SATELLITE}" alt="Experiment site" title="Figure 1" caption="The main experiment site in the Rocky Mountains." width="640">

<met bibliography>
${REPORT_ENTRIES}
</met>
</met>
<met tab id="report-2023" label="2023">
In the first project year, in-situ measurements were performed at the primary field site.
</met>
</met>

</met>`;

// The same page as it had to be written before the preset.
const REPORT_PAGE_LONG = `<met project preset="page">

<met project-header>
<met text as="h2">Orography-influenced riming and secondary ice production (CORSIPP)</met>
<met project-section label="Byline">
Project based at \\\\
**University of Leipzig, Phase 2**

University of Leipzig: Anton Kötsche (PhD Student), Heike Kalesse-Los (PI) and Maximilian Maahn (PI)
</met>
</met>

<met tabs active="long-final-report" variant="legacy">
<met tab id="long-final-report" label="Final report">
<met project-body justify>
Snowfall plays an important role in the Earth's water cycle, especially in orographically complex regions <met cite ref="long-kotsche-2026" text="(Kötsche et al., 2026)">. CORSIPP aims to answer the following questions:
  * Which processes influence snowfall formation and snowfall rates in complex terrain?
  * Which microphysical processes dominate precipitation formation?

=== Observations ===
Every particle was imaged by a video in situ snowfall sensor <met cite ref="long-maahn-2024" prenote="VISSS,">.

<met figure src="${SATELLITE}" alt="Experiment site" title="Figure 1" caption="The main experiment site in the Rocky Mountains." width="640" caption-align="justify">
</met>
<met project-references>
<met bibliography label="References" variant="legacy" heading-level="4" density="comfortable">
<met reference id="long-kotsche-2026" doi="10.5194/acp-26-3277-2026">
Kötsche, A., M. Maahn, V. Ettrichrätz, and H. Kalesse-Los, 2026: Snow microphysical processes in orographic turbulence revealed by cloud radar and in situ snowfall camera observations, Atmospheric Chemistry and Physics, 26(4), 3277–3297.
</met>
<met reference id="long-maahn-2024" doi="10.5194/amt-17-899-2024">
Maahn, M., D. Moisseev, I. Steinke, N. Maherndl, and M. D. Shupe, 2024: Introducing the Video In Situ Snowfall Sensor (VISSS), Atmos. Meas. Tech., 17, 899–919.
</met>
</met>
</met>
</met>
<met tab id="long-report-2023" label="2023">
<met project-body justify>
In the first project year, in-situ measurements were performed at the primary field site.
</met>
</met>
</met>

</met>`;

export const projectDocs: ComponentDocDescriptor = {
  name: "project",
  title: "Project",
  wide: true,
  category: "Layout & content",
  summary:
    "The page shell for a research project: a readable article or a card, sized and styled with tokens, wrapping ordinary DokuWiki content and components.",
  related: ["project-header", "project-section", "tabs", "text", "card-grid"],
  presets: [
    {
      id: "report",
      title: "Report page",
      description:
        '`preset="report"` needs only the text: the prose of each tab becomes a justified `project-body`, each bibliography a `project-references`, captions are justified, and the lines after the title the byline. Citations use the ids of the references.',
      markup: REPORT_PAGE,
    },
    {
      id: "article",
      title: "Article",
      markup: `<met project>\n${PROJECT_BODY}\n</met>`,
    },
    {
      id: "production-page",
      title: "Production project page",
      description:
        "A report page with metadata. The metadata props (`program`, `funder`, `phase`, dates, `same-as`, ...) are never displayed: they describe the project to search engines as a schema.org `ResearchProject` - with the header's title, institution and people - rendered on the server.",
      markup: `<met project preset="report" program="SPP 2115 PROM" funder="Deutsche Forschungsgemeinschaft (DFG)" start-date="2019" keywords="polarimetric radar, precipitation, hydrometeors">
${PRODUCTION_HEADER}

<met tabs>
<met tab id="abstract" label="Abstract" icon="document">
Precipitation processes in a seamless column, from the cloud to the ground, observed with polarimetric radar and in-situ instruments.
</met>
<met tab id="2023" label="2023" icon="calendar">
In 2023 the retrieval was extended to the full radar network.
</met>
<met tab id="2022" label="2022" icon="calendar">
The first year of the second phase.
</met>
</met>
</met>`,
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
    title: "The smallest report page",
    markup: `<met project preset="report">
<met project-header>
===== Project title =====
Project based at **University of Leipzig**
</met>
<met tabs>
<met tab id="abstract" label="Abstract">
What the project is about.
</met>
<met tab id="report" label="Report 2026">
What was found.
</met>
</met>
</met>`,
  },
  examples: [
    {
      id: "report-long-form",
      title: "The same page written out",
      description:
        'What `preset="report"` writes for you, by hand. Both render the same page; this form stays valid, for the page that needs one part different.',
      markup: REPORT_PAGE_LONG,
    },
    {
      id: "report-references",
      title: "References and citations",
      description:
        "Each reference has a short id, and `ref` names it. Both tabs list the same paper under one id: every citation goes to the entry in its own tab.",
      markup: `<met project preset="report">
<met tabs>
<met tab id="refs-2026" label="2026">
Riming in complex terrain was studied by <met cite ref="kotsche-2026" mode="narrative">, with images of every particle <met cite ref="maahn-2024">.

<met bibliography>
${REPORT_ENTRIES}
</met>
</met>
<met tab id="refs-2024" label="2024">
The snowfall camera was put into service <met cite ref="maahn-2024">.

<met bibliography>
${MAAHN_ENTRY}
</met>
</met>
</met>
</met>`,
    },
    {
      id: "report-figure",
      title: "Figure with a cited source",
      description:
        "The caption is the figure's content, so it can cite. The cross-reference takes its text from the figure's title.",
      markup: `<met project preset="report">
The radar stood next to the snowfall camera (see <met xref target="report-site" format="short">).

<met figure
    id="report-site"
    src="${SATELLITE}"
    alt="Experiment site"
    title="Figure 1"
    width="640">
The main experiment site in the Rocky Mountains, as described by <met cite ref="kotsche-2026" mode="narrative">.
</met>

<met bibliography>
${KOTSCHE_ENTRY}
</met>
</met>`,
    },
    {
      id: "report-plain",
      title: "Report page without a card",
      description:
        '`preset="report-plain"` is the same structure on the page itself: no surface, border or fixed width.',
      markup: `<met project preset="report-plain">
<met project-header>
===== Quantitative precipitation estimation (QPE) =====
Lead: **University of Bonn**
</met>
<met tabs>
<met tab id="plain-overview" label="Overview">
Physics-based precipitation estimation using polarimetric radars and commercial microwave links.
</met>
<met tab id="plain-results" label="Results">
Attenuation correction improved the estimates in heavy rain.
</met>
</met>
</met>`,
    },
    {
      id: "report-own-section",
      title: "One tab with sections of its own",
      description:
        "A tab that contains a section directly is left exactly as written, so one tab can use `summary`, `notes` or an unjustified body while the others stay plain text.",
      markup: `<met project preset="report">
<met tabs>
<met tab id="own-report" label="Report">
This tab is plain text, so it is wrapped for you.
</met>
<met tab id="own-findings" label="Key findings">
<met project-section kind="summary" heading="Key findings" surface="card">
  * Riming efficiency correlates strongly with sub-cloud relative humidity.
  * Aggregate density estimates improved by 30%.
</met>
<met project-body>
This body is not justified.
</met>
</met>
</met>
</met>`,
    },
    {
      id: "figure-defaults",
      title: "Defaults for every figure",
      description:
        "`figure-defaults` on the project sets figure attributes once, as on a figure grid; a figure's own attribute wins.",
      markup: `<met project preset="report" figure-defaults='{"variant":"outline","background":"white"}'>
Both figures have an outline and a white background.

<met figure src="${RADAR(1)}" alt="Radar reflectivity" title="Figure 1" width="420" caption="Reflectivity during the passage of a cold front, with the melting layer visible as a band of enhanced values near 1.8 km height.">

<met figure src="${RADAR(3)}" alt="Specific differential phase" title="Figure 2" width="420" caption-align="center" caption="This caption is centered.">
</met>`,
    },
    {
      id: "sections",
      title: "A page built from sections",
      description:
        "Header, body and references each get their own responsive rules: the body is justified on wide screens and ragged on phones, lists and captions are never justified, and long DOIs wrap.",
      height: 900,
      markup: `<met project layout="box" width="wide" padding="md">
${SECTION_HEADER}

<met tabs active="abstract" variant="legacy">
<met tab id="abstract" label="Abstract">
${SECTION_BODY}

==== References ====
${SECTION_REFERENCES_LIST}
</met>
<met tab id="y2025" label="2025">
${SECTION_BODY}
</met>
</met>
</met>`,
    },
    {
      id: "custom-width",
      title: "Exact maximum width",
      markup: `<met project max-width="720" background="accent-soft" radius="md">
A shell capped at 720 px on an accent-tinted background.
</met>`,
    },
    {
      id: "percent-width",
      title: "Maximum width with units",
      description:
        "`max-width` takes any CSS length - a percentage of the content area, `rem`, viewport or container units - or a `min()`/`clamp()` expression. A bare number is still pixels.",
      markup: `<met project layout="box" max-width="80%" padding="md">
A card at most 80% of the surrounding content width.
</met>
<met project layout="box" max-width="min(100%, 40rem)" padding="md" variant="outlined">
A card capped at 40rem, never wider than its container.
</met>`,
    },
    {
      id: "hero",
      title: "Hero layout",
      description:
        "The title and metadata sit on a flat, softly tinted band; the tab strip and panels below stay on the plain card surface.",
      markup: `<met project layout="hero">\n${PROJECT_BODY}\n</met>`,
    },
    {
      id: "split",
      title: "Split layout",
      description:
        "The title moves into a sticky column beside the content on wide cards and stacks above it on narrow ones - no breakpoint to configure. Scroll: the title stays in view until the card ends.",
      window: { height: 420, scroll: true },
      markup: `<met project layout="split">\n${PROJECT_BODY}\n</met>`,
    },
    {
      id: "centered",
      title: "Centered layout",
      markup: `<met project layout="centered" variant="accent">\n${PROJECT_BODY}\n</met>`,
    },
    {
      id: "stack",
      title: "Stack layout",
      description:
        "A plain container that spaces its children with one consistent, width-aware gap - ideal for a summary card.",
      markup: `<met project layout="stack" width="reading" variant="elevated">
<met text variant="eyebrow">
Project summary
</met>
<met text variant="display">
CORSIPP
</met>
<met text variant="lead">
Orography-influenced riming and secondary ice production.
</met>
<met text variant="caption">
University of Leipzig · 2023-2026
</met>
</met>`,
    },
    {
      id: "glass",
      title: "Glass variant",
      description:
        "A translucent, frosted card for pages with an image or gradient behind the content.",
      markup: `<met project variant="glass" layout="box" padding="lg" width="reading">
===== Field site =====
The frosted card lets a page background show through while keeping text legible.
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
  wide: true,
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
    {
      id: "layout-editorial",
      title: "Editorial: a lead card twice as wide",
      description:
        '`layout="editorial"` gives the first card two columns once the grid has room for them; on a narrow grid it falls back to one column. Cards keep their DOM order.',
      markup: `<met card-grid layout="editorial" min-card-width="200" gap="20">
<met card image="${SYNOPTIC}" alt="Synoptic chart" title="Storm of the season" subtitle="Lead story" appearance="elevated" href="https://example.org/storm" clickable>
<met card-section>
A deepening low brought gale-force gusts to the whole coast.
</met>
</met>
<met card image="${RADAR(1)}" alt="Radar image" title="Radar">
<met card-section>
Second card.
</met>
</met>
<met card image="${RADAR(2)}" alt="Radar image" title="Soundings">
<met card-section>
Third card.
</met>
</met>
<met card image="${RADAR(3)}" alt="Radar image" title="Lidar">
<met card-section>
Fourth card.
</met>
</met>
</met>`,
    },
    {
      id: "layout-list",
      title: "List: one card per row, media beside the text",
      description:
        '`layout="list"` makes a single full-width column. Pair it with cards whose `layout` is `horizontal` or `auto`, so the image sits beside the text on wide screens and above it on phones.',
      markup: `<met card-grid layout="list" card-defaults='{"layout":"auto","mediaWidth":"30%"}'>
<met card image="${RADAR(4)}" alt="Radar image" title="Polarimetric radar" subtitle="2024 – 2025" href="https://example.org/radar">
<met card-section>
Two winters of observations at the mountain site.
</met>
<met card-section variant="metadata" label="Instrument">
W-band cloud radar
</met>
</met>
<met card image="${RADAR(5)}" alt="Radar image" title="Ground station" subtitle="2025">
<met card-section>
Disdrometer, pluviometer and a weather station.
</met>
<met card-section variant="metadata" label="Instrument">
Laser disdrometer
</met>
</met>
</met>`,
    },
    {
      id: "span",
      title: "Wider cards with span",
      description:
        '`span` on a card asks for more columns (1-4). The grid clamps it to the columns it really has, so `span="3"` on a two-column grid takes two columns instead of overflowing. Make the preview narrower to watch it adapt.',
      markup: `<met card-grid min-card-width="180" gap="16">
<met card title="Three columns" span="3" appearance="outlined">
<met card-section>
span="3" - clamped to the columns available.
</met>
</met>
<met card title="One">
<met card-section>
Default width.
</met>
</met>
<met card title="Two" span="2" appearance="outlined">
<met card-section>
span="2"
</met>
</met>
<met card title="One more">
<met card-section>
Default width.
</met>
</met>
</met>`,
    },
    {
      id: "max-card-width",
      title: "Few cards on a wide page",
      description:
        "`max-card-width` stops columns from growing past a width and centers them, so two cards do not stretch across a wide page.",
      markup: `<met card-grid min-card-width="220" max-card-width="320">
<met card image="${RADAR(1)}" alt="Radar image" title="Radar">
<met card-section>
At most 320 px wide.
</met>
</met>
<met card image="${RADAR(2)}" alt="Radar image" title="Lidar">
<met card-section>
Centred with its neighbour.
</met>
</met>
</met>`,
    },
    {
      id: "mixed-modes",
      title: "Aligned rows next to a horizontal card",
      description:
        "Vertical cards share row tracks (subgrid), so their sections line up. A card with any other layout lays out its own content and stretches to the row height; it does not disturb its neighbors' alignment.",
      markup: `<met card-grid min-card-width="220">
<met card image="${RADAR(3)}" alt="Radar image" title="Short title">
<met card-section variant="metadata" label="Period">
2024
</met>
<met card-section>
A short text.
</met>
</met>
<met card image="${RADAR(6)}" alt="Radar image" title="A much longer title that wraps onto two lines">
<met card-section variant="metadata" label="Period">
2025
</met>
<met card-section>
The Period rows still line up.
</met>
</met>
<met card image="${SATELLITE}" alt="Satellite view" title="Horizontal" layout="horizontal" media-width="40%">
<met card-section>
Lays out its own content.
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
    {
      id: "clickable",
      title: "The whole card is the link",
      description:
        "`clickable` (with `href`) stretches the title link over the card: one real link, one focus ring, one tab stop. Links inside sections stay separate targets. Without `clickable`, only the image and heading are the link.",
      markup: `<met card-grid min-card-width="240">
<met card image="${RADAR(3)}" alt="Radar at the field site" title="Clickable" subtitle="Click anywhere" href="https://example.org/campaign" clickable>
<met card-section>
The whole card opens the campaign page; [[https://example.org/data|the data set]] keeps its own target.
</met>
</met>
<met card image="${RADAR(4)}" alt="Radar at the field site" title="Default" subtitle="Image and title only" href="https://example.org/campaign">
<met card-section>
Only the image and the heading are the link here.
</met>
</met>
</met>`,
    },
    {
      id: "badge",
      title: "Badges",
      description:
        "`badge` pins a short plain-text label (a status, category or year) to the top-start corner. It takes no layout space, so badged and unbadged cards still line up. `badge-variant` sets its look: `solid` (the default), `frosted`, `dark` or `accent`.",
      markup: `<met card-grid min-card-width="220">
<met card image="${RADAR(1)}" alt="Radar image" title="Ongoing campaign" badge="Active" badge-variant="frosted">
<met card-section>
Over the image.
</met>
</met>
<met card title="Text-only card" badge="2025" appearance="outlined">
<met card-section>
On a card without an image.
</met>
</met>
<met card image="${RADAR(2)}" alt="Radar image" title="No badge">
<met card-section>
Rows still align.
</met>
</met>
</met>`,
    },
    {
      id: "overlay",
      title: "Text over the image",
      description:
        '`media-position="overlay"` fills the card with the image and darkens it under the text; `background` does the same without the scrim, for images that keep text readable. Without an image, both fall back to the normal layout.',
      markup: `<met card-grid min-card-width="240">
<met card image="${SYNOPTIC}" alt="Synoptic chart" title="Overlay" subtitle="With a scrim" media-position="overlay" href="https://example.org/storm" clickable>
<met card-section>
Text over a darkened image.
</met>
</met>
<met card image="${SATELLITE}" alt="Satellite view" title="Background" subtitle="No scrim" media-position="background">
<met card-section>
Use with dark, calm images.
</met>
</met>
<met card title="Overlay without image" media-position="overlay">
<met card-section>
Falls back to the normal layout.
</met>
</met>
</met>`,
    },
    {
      id: "horizontal",
      title: "Media beside the text",
      description:
        '`layout="horizontal"` puts the image at the start; `media-position="end"` moves it to the end and `media-width` sets its share. `layout="auto"` switches between stacked and side by side from the card\'s own width.',
      markup: `<met card-grid layout="list">
<met card image="${RADAR(5)}" alt="Radar image" title="Start" subtitle="layout=horizontal" layout="horizontal" media-width="35%">
<met card-section>
Image first, text fills the rest.
</met>
</met>
<met card image="${RADAR(6)}" alt="Radar image" title="End" subtitle="media-position=end, layout=auto" layout="auto" media-position="end">
<met card-section>
Stacked when the card is narrower than 32rem, side by side when wider.
</met>
</met>
</met>`,
    },
    {
      id: "precedence",
      title: "Which value wins",
      description:
        "Grid defaults apply to every card; a preset overrides them; an attribute on the card overrides both.",
      markup: `<met card-grid min-card-width="200" card-defaults='{"appearance":"outlined","density":"compact"}'>
<met card title="Grid default" subtitle="outlined, compact">
<met card-section>
From card-defaults.
</met>
</met>
<met card title="Preset" subtitle="preset=project: elevated" preset="project" href="https://example.org/project">
<met card-section>
The preset beats card-defaults.
</met>
</met>
<met card title="Explicit" subtitle="preset=project appearance=flat" preset="project" appearance="flat" href="https://example.org/project">
<met card-section>
The attribute beats the preset.
</met>
</met>
</met>`,
    },
    {
      id: "math-in-card",
      title: "Math in card text",
      description:
        "Delimited LaTeX in a section is typeset like `<met math>`; prices stay text.",
      markup: `<met card-grid min-card-width="240">
<met card title="Potential temperature" appearance="outlined">
<met card-section>
$$\\theta = T\\left(\\frac{p_0}{p}\\right)^{R_d/c_p}$$
</met>
<met card-section variant="metadata" label="Units">
$\\mathrm{K}$, costs $5 to print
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
    {
      id: "content-variants",
      title: "Tags, figures, a quote and actions",
      description:
        "`tags` turns a list into pills, `stats` shows each item's bold number over its label, `quote` is a pull quote in a real blockquote, and `actions` lays links out as a row.",
      markup: `<met card-grid min-card-width="260">
<met card title="Cloud radar group">
<met card-section variant="tags">
  * radar
  * polarimetry
  * snowfall
</met>
<met card-section variant="stats">
  * **42** papers
  * **7** grants
  * **3** sites
</met>
<met card-section variant="quote">
Measurements first, models second.
</met>
<met card-section variant="actions">
[[https://example.org/data|Data]] [[https://example.org/papers|Papers]]
</met>
</met>
</met>`,
    },
  ],
};

export const heroDocs: ComponentDocDescriptor = {
  name: "hero",
  title: "Homepage hero",
  wide: true,
  category: "Layout & content",
  summary:
    "The page's introduction: a native `<header>` rendered on the server, with the page's one `<h1>` (plus an optional second title line), an optional eyebrow and summary, and any content below. No JavaScript.",
  related: ["section", "logo-grid", "seo"],
  presets: [
    {
      id: "centered",
      title: "Centered homepage hero",
      markup: `<met hero title="Polarimetric Radar Observations meet Atmospheric Modelling" summary="A coordinated research programme advancing understanding of clouds and precipitation."></met>`,
    },
    {
      id: "two-line-title",
      title: "Title with a subtitle line",
      markup: `<met hero eyebrow="DFG Priority Programme SPP 2115" title="Polarimetric Radar Observations meet Atmospheric Modelling (PROM) –" subtitle="Fusion of Radar Polarimetry and Numerical Atmospheric Modelling"></met>`,
    },
  ],
  quickStart: {
    id: "quick-start",
    title: "Homepage title",
    markup: `<met hero title="Research programme name"></met>`,
  },
  examples: [
    {
      id: "wide-intro",
      title: "Wide, start-aligned introduction",
      description:
        "The hero stays in the server HTML, so the main heading is painted before any JavaScript runs. Without `title`, the page title (then the wiki title) is used.",
      markup: `<met hero title="Atmospheric observations for better forecasts" summary="Connecting observations, process understanding and prediction." align="start" width="wide" title-size="lg" tone="neutral"></met>`,
    },
  ],
};

export const logoGridDocs: ComponentDocDescriptor = {
  name: "logo-grid",
  title: "Logo grid",
  wide: true,
  category: "Layout & content",
  summary:
    "A responsive, named list of partner and funder logos (`<ul>` of `<met logo>`). Each logo gets its real width and height and a responsive `srcset`, so the grid never shifts the layout.",
  related: ["hero", "section", "figure-grid"],
  presets: [
    {
      id: "partners",
      title: "Programme partners",
      markup: `<met logo-grid label="Programme partners and funders">
<met logo src="${PARTNER_LOGO}" alt="Partner institution" href="https://example.org/partner" width="220">
<met logo src="${FUNDER_LOGO}" alt="Research funder" href="https://example.org/funder" width="220">
</met>`,
    },
    {
      id: "muted-cards",
      title: "Muted logos on cards",
      markup: `<met logo-grid variant="card" logo-height="md" gap="lg">
<met logo src="${PARTNER_LOGO}" alt="Partner institution">
<met logo src="${FUNDER_LOGO}" alt="Research funder">
</met>`,
    },
  ],
  quickStart: {
    id: "quick-start",
    title: "Two logos",
    markup: `<met logo-grid>
<met logo src="${PARTNER_LOGO}" alt="Partner A">
<met logo src="${FUNDER_LOGO}" alt="Partner B">
</met>`,
  },
  examples: [
    {
      id: "five-columns",
      title: "Larger partner group",
      description:
        "`columns` is a maximum: each column keeps at least 10rem, so the grid steps down by itself in a narrower column, and stacks in order below 48em. `muted` shows the logos in grayscale until hovered or focused.",
      markup: `<met logo-grid columns="5" label="Consortium partners" variant="muted">
<met logo src="${PARTNER_LOGO}" alt="Institute A" width="180">
<met logo src="${FUNDER_LOGO}" alt="Institute B" width="180">
<met logo src="${PARTNER_LOGO}" alt="Institute C" width="180">
</met>`,
    },
  ],
  childTemplates: {
    logo: (i) =>
      `<met logo src="${i % 2 ? FUNDER_LOGO : PARTNER_LOGO}" alt="Logo ${i + 1}">`,
  },
};

export const logoDocs: ComponentDocDescriptor = {
  name: "logo",
  title: "Logo",
  category: "Layout & content",
  contextOf: "logo-grid",
  summary:
    "One logo of a logo grid: an `<img>` (a URL or a DokuWiki media ID such as `add:logo.png`) with its alt text, optionally linked. Its size is read from the file.",
  related: ["logo-grid"],
  presets: [],
  quickStart: logoGridDocs.quickStart,
  examples: [],
};

export const sectionDocs: ComponentDocDescriptor = {
  name: "section",
  title: "Page section",
  wide: true,
  category: "Layout & content",
  summary:
    "A native `<section>` with an optional server-rendered heading (and TOC entry) that names it as a landmark, on the shared reading measure.",
  related: ["hero", "project-section", "text"],
  replacedBy: { label: "heading" },
  presets: [
    {
      id: "objectives",
      title: "Homepage objectives",
      markup: `<met section heading="Major objectives and vision">
Programme overview text and an ordinary DokuWiki list.

  * First objective
  * Second objective
</met>`,
    },
  ],
  quickStart: {
    id: "quick-start",
    title: "Named section",
    markup: `<met section heading="About this programme">
Content for this page section.
</met>`,
  },
  examples: [
    {
      id: "subsection",
      title: "Nested section heading",
      description:
        'Set a deeper heading level when the section belongs under another section in the document outline; `variant="tinted"` sets it on a soft accent-tinted panel.',
      markup: `<met section heading="Methods" heading-level="3" spacing="lg" variant="tinted">
Methods overview.
</met>`,
    },
    {
      id: "wide-centered",
      title: "Wide, centred band",
      description:
        '`width` shares the hero\'s measure scale; `align="center"` centres the heading and content.',
      markup: `<met section heading="Partners" width="wide" align="center">
Institutions contributing to the programme.
</met>`,
    },
    {
      id: "card",
      title: "An overview box",
      description:
        "`variant=\"card\"` raises the section as one block - the same card as `<met project>`, on the same design tokens - for an overview such as a programme's research areas. `shadow` and `padding` override the variant's defaults.",
      markup: `<met section label="Research areas" variant="card">
<met tabs label="Research areas" variant="solid" fit="fill" overflow="wrap" sticky="none">
<met tab id="area-qpe" label="P1: QPE">
==== P1: Quantitative Precipitation Estimation ====

Improving QPE for liquid, solid and mixed-phase precipitation.
</met>
<met tab id="area-qpn" label="P2: QPN">
==== P2: Quantitative Precipitation Nowcasting ====

Enhancing the lead time and skill of nowcasting.
</met>
<met tab id="area-infrastructure" label="C1: Infrastructure">
==== C1: Infrastructure ====

A shared data platform for all projects.
</met>
</met>
</met>`,
    },
  ],
};

export const seoDocs: ComponentDocDescriptor = {
  name: "seo",
  title: "Page SEO metadata",
  category: "Layout & content",
  summary:
    "Metadata only: describes the page's main entity for JSON-LD and social previews and renders nothing. On the start page it also declares the site's name and publisher, which every other page then references.",
  related: ["project", "hero"],
  presets: [
    {
      id: "research-programme",
      title: "Research programme",
      markup: `<met seo name="Polarimetric Radar Observations meet Atmospheric Modelling" alternate-name="PROM, SPP 2115" site-name="PROM" identifier="SPP 2115" funder="Deutsche Forschungsgemeinschaft (DFG)" institution="University of Bonn" keywords="radar polarimetry, clouds, precipitation" logo="add:dfg_priority_2115_prom.jpeg">`,
    },
  ],
  quickStart: {
    id: "quick-start",
    title: "Page identity",
    markup: `<met seo name="Research programme name">`,
  },
  examples: [
    {
      id: "social-preview",
      title: "Explicit social image",
      description:
        "Use a representative wide image for social previews and keep the programme logo separate. Describe the preview image for Open Graph consumers.",
      markup: `<met seo name="Research programme name" logo="programme-logo.png" image="field-campaign.jpg" social-image="social-card.jpg" social-image-alt="Radar observatory above a snow-covered field site" same-as="https://example.org/programme">`,
    },
    {
      id: "about-page",
      title: "Typed page",
      description:
        "`page-type` sets the page's schema.org type; `entity` describes an organization rather than a research project.",
      markup: `<met seo page-type="AboutPage" entity="Organization" name="Radar meteorology group" description="Who we are and what we work on.">`,
    },
  ],
};
