import { sample } from "../sampleAssets";
import type { ComponentDocDescriptor } from "./types";

const SYNOPTIC = sample("synoptic-chart.svg");
const SATELLITE = sample("satellite-view.svg");
const SOUNDING = sample("sounding-profile.svg");
const RADAR = (i: 1 | 2 | 3 | 4 | 5 | 6) => sample(`radar-${i}.svg`);

const FIGURE_HOVER_TOKENS = ["zoom", "lift", "glow", "brighten", "desaturate"];

export const figureDocs: ComponentDocDescriptor = {
  name: "figure",
  title: "Figure",
  category: "Media",
  summary:
    "A single image with an optional title, rich caption, attribution, and an accessible lightbox with zoom and pan - the basic unit of every figure on a research page.",
  related: ["figure-grid", "carousel", "xref", "math"],
  controls: {
    hoverEffect: { type: "tokens", options: FIGURE_HOVER_TOKENS },
    modifiers: {
      type: "tokens",
      options: [
        "outline",
        "card",
        "frame",
        "quiet",
        "modern",
        "shadow",
        "hover-zoom",
        "hover-lift",
        "center-text",
      ],
    },
  },
  presets: [
    {
      id: "default",
      title: "Captioned figure",
      markup: `<met figure
    src="${SYNOPTIC}"
    alt="Surface analysis with a deepening low over the North Sea"
    title="Figure 1"
    caption="00 UTC surface analysis: a deepening low with a tightening pressure gradient.">`,
    },
    {
      id: "card-hover",
      title: "Card + hover",
      markup: `<met figure
    src="${SATELLITE}"
    alt="Infrared satellite composite"
    title="Figure 2"
    caption="Convective banding wrapping into the circulation centre."
    width="480"
    variant="card"
    caption-align="center"
    hover-effect="lift zoom">`,
    },
    {
      id: "lightbox-zoom",
      title: "Lightbox + zoom",
      markup: `<met figure
    src="${SYNOPTIC}"
    alt="Surface analysis chart"
    title="Figure 3"
    caption="Click to open the lightbox, then scroll to zoom or drag to pan."
    width="480"
    variant="modern"
    lightbox
    zoomable
    max-zoom="6">`,
    },
    {
      id: "math-caption",
      title: "Math in caption",
      markup: `<met figure
    src="${RADAR(3)}"
    alt="Specific differential phase field"
    title="Figure 4"
    caption="$K_{DP} \\gt 2 ^\\circ \\mathrm{km}^{-1}$ can result from a broad range of particle number concentrations."
    width="420"
    variant="outline"
    caption-align="left">`,
    },
  ],
  quickStart: {
    id: "quick-start",
    title: "Minimal figure",
    markup: `<met figure src="${SYNOPTIC}" alt="Surface analysis chart" caption="00 UTC surface analysis.">`,
  },
  examples: [
    {
      id: "body-caption",
      title: "Caption written as body content",
      description:
        "Write the caption between the tags to use inline formatting, links, math (`$...$` or `<met math>`) and citations without escaping them inside an attribute.",
      markup: `<met figure src="${SOUNDING}" alt="Skew-T sounding" title="Figure 5">Sounding at 12 UTC: <strong>steep low-level lapse rates</strong> ($\\Gamma \\approx 9\\,\\mathrm{K\\,km^{-1}}$) and a dry layer above <met math tex="700\\,\\mathrm{hPa}">, see <a href="https://www.wmo.int">WMO</a>.</met>`,
    },
    {
      id: "attribution",
      title: "Source, credit and license",
      markup: `<met figure
    src="${SATELLITE}"
    alt="Satellite view of a cyclone"
    caption="Mid-latitude cyclone seen in the infrared channel."
    source="EUMETSAT"
    credit="Example Archive"
    license="CC BY 4.0">`,
    },
    {
      id: "float",
      title: "Floating beside text",
      description:
        "`position` floats the figure so the surrounding paragraph wraps around it.",
      markup: `<met figure src="${SOUNDING}" alt="Sounding profile" caption="Profile at the field site." width="220" position="float-right">

The sounding shows a well-mixed boundary layer capped by an inversion near 850 hPa. Above, the profile is close to moist adiabatic, which is typical for the post-frontal sector of a mid-latitude cyclone, while the dry slot aloft marks the intrusion of stratospheric air.`,
    },
    {
      id: "overlay",
      title: "Caption overlay on hover",
      markup: `<met figure src="${RADAR(5)}" alt="Radar reflectivity" title="Reflectivity" caption="Bow echo tracking east-northeast." width="420" caption-overlay="hover" variant="modern">`,
    },
    {
      id: "decorative",
      title: "Decorative image",
      description:
        '`decorative` hides a purely ornamental image from assistive technology (`alt=""`), and silences the missing-alt-text warning.',
      markup: `<met figure src="${RADAR(2)}" decorative width="200">`,
    },
    {
      id: "deprecated-click-action",
      title: "Legacy click-action (compatibility)",
      description:
        "`click-action` and `zoom-pan` are permanent aliases of `lightbox` and `zoomable` - existing pages keep working, new content should use the new names.",
      markup: `<met figure src="${SYNOPTIC}" alt="Chart" caption="Legacy attribute names." click-action="lightbox" zoom-pan>`,
    },
  ],
};

export const figureGridDocs: ComponentDocDescriptor = {
  name: "figure-grid",
  title: "Figure grid",
  category: "Media",
  summary:
    "A responsive gallery of figures - side-by-side panels, model or ensemble comparisons - with one shared caption and a gallery lightbox.",
  related: ["figure", "carousel", "card-grid"],
  controls: {
    images: { type: "imageList" },
    figureDefaults: {
      type: "json",
      placeholder: '{"variant": "card", "captionAlign": "center"}',
    },
    hoverEffect: { type: "tokens", options: FIGURE_HOVER_TOKENS },
    modifiers: {
      type: "tokens",
      options: [
        "outline",
        "card",
        "frame",
        "quiet",
        "modern",
        "shadow",
        "hover-zoom",
        "hover-lift",
        "center-text",
      ],
    },
  },
  presets: [
    {
      id: "composed",
      title: "Nested figures",
      markup: `<met figure-grid columns="2" caption="Left: convective cores. Right: the surrounding stratiform region." variant="outline">
  <met figure src="${RADAR(1)}" alt="Convective cores" title="(a)">
  <met figure src="${RADAR(4)}" alt="Stratiform precipitation" title="(b)">
</met>`,
    },
    {
      id: "gallery",
      title: "Lightbox gallery",
      markup: `<met figure-grid columns="3" lightbox zoomable caption="Radar loop - open any frame and use the arrow keys to step through.">
  <met figure src="${RADAR(1)}" alt="Frame 1" title="12:00 UTC">
  <met figure src="${RADAR(2)}" alt="Frame 2" title="12:10 UTC">
  <met figure src="${RADAR(3)}" alt="Frame 3" title="12:20 UTC">
  <met figure src="${RADAR(4)}" alt="Frame 4" title="12:30 UTC">
  <met figure src="${RADAR(5)}" alt="Frame 5" title="12:40 UTC">
  <met figure src="${RADAR(6)}" alt="Frame 6" title="12:50 UTC">
</met>`,
    },
    {
      id: "row",
      title: "Row layout",
      markup: `<met figure-grid layout="row" variant="card" target-row-height="200">
  <met figure src="${SYNOPTIC}" alt="Synoptic chart" title="Analysis">
  <met figure src="${SOUNDING}" alt="Sounding" title="Sounding">
  <met figure src="${SATELLITE}" alt="Satellite" title="Satellite">
</met>`,
    },
    {
      id: "legacy-images",
      title: "Legacy images JSON",
      markup: `<met figure-grid
    columns="2"
    caption="The original data form: one images attribute with a JSON list."
    images='[{"src":"${RADAR(2)}","alt":"Panel A","title":"Panel A"},{"src":"${RADAR(5)}","alt":"Panel B","title":"Panel B"}]'>`,
    },
  ],
  quickStart: {
    id: "quick-start",
    title: "Two panels side by side",
    markup: `<met figure-grid columns="2">
  <met figure src="${RADAR(1)}" alt="Reflectivity" title="(a) Reflectivity">
  <met figure src="${RADAR(4)}" alt="Differential reflectivity" title="(b) Differential reflectivity">
</met>`,
  },
  examples: [
    {
      id: "ensemble",
      title: "Model / ensemble comparison",
      description:
        "A shared `figure-defaults` styles every panel; each nested figure can still override any of them.",
      markup: `<met figure-grid columns="3" title="Figure 6" caption="Accumulated precipitation in three ensemble members." figure-defaults='{"variant":"card","captionAlign":"center"}'>
  <met figure src="${RADAR(1)}" alt="Member 1" title="Member 1">
  <met figure src="${RADAR(3)}" alt="Member 2" title="Member 2">
  <met figure src="${RADAR(6)}" alt="Member 3" title="Member 3" caption-align="left" caption="Outlier member.">
</met>`,
    },
    {
      id: "nested-grid",
      title: "A grid inside a grid",
      markup: `<met figure-grid columns="2">
  <met figure src="${SYNOPTIC}" alt="Overview chart" title="Overview">
  <met figure-grid columns="2">
    <met figure src="${RADAR(2)}" alt="Detail 1" title="Detail 1">
    <met figure src="${RADAR(5)}" alt="Detail 2" title="Detail 2">
  </met>
</met>`,
    },
    {
      id: "justified",
      title: "Justified rows",
      markup: `<met figure-grid layout="justified" target-row-height="180">
  <met figure src="${SATELLITE}" alt="Satellite">
  <met figure src="${SOUNDING}" alt="Sounding">
  <met figure src="${SYNOPTIC}" alt="Chart">
  <met figure src="${RADAR(4)}" alt="Radar">
</met>`,
    },
    {
      id: "masonry",
      title: "Masonry columns",
      description:
        "Balanced columns where every image keeps its own height - nothing is cropped, no ragged row gaps.",
      markup: `<met figure-grid layout="masonry" columns="3" title="Figure 4" caption="Observations from the 2025 campaign.">
  <met figure src="${SATELLITE}" alt="Satellite view" caption="Satellite view.">
  <met figure src="${SOUNDING}" alt="Sounding" caption="Sounding at 12 UTC.">
  <met figure src="${SYNOPTIC}" alt="Synoptic chart" caption="Synoptic chart.">
  <met figure src="${RADAR(4)}" alt="Radar" caption="Radar reflectivity.">
  <met figure src="${RADAR(5)}" alt="Radar" caption="Differential reflectivity.">
</met>`,
    },
    {
      id: "phone-gallery",
      title: "On a phone: a swipeable gallery",
      description:
        'Below `scroll-below` (30rem, the grid\'s own width) a grid becomes a snap-scrolling gallery of large panels with a pager, instead of shrinking or stacking them (`responsive="scroll"`, the default; `responsive="stack"` stacks).',
      markup: `<met figure-grid columns="3" title="Figure 5" caption="Radar reflectivity at three times.">
  <met figure src="${RADAR(1)}" alt="Radar 10:00" title="(a)" caption="10:00 UTC">
  <met figure src="${RADAR(2)}" alt="Radar 10:15" title="(b)" caption="10:15 UTC">
  <met figure src="${RADAR(3)}" alt="Radar 10:30" title="(c)" caption="10:30 UTC">
</met>`,
    },
    {
      id: "strip",
      title: "A swipeable strip",
      description:
        "One row that scrolls and snaps to each image - compact on a phone, keyboard-scrollable.",
      markup: `<met figure-grid layout="strip" title="Radar loop">
  <met figure src="${RADAR(1)}" alt="Radar 10:00" caption="10:00 UTC">
  <met figure src="${RADAR(2)}" alt="Radar 10:15" caption="10:15 UTC">
  <met figure src="${RADAR(3)}" alt="Radar 10:30" caption="10:30 UTC">
  <met figure src="${RADAR(4)}" alt="Radar 10:45" caption="10:45 UTC">
</met>`,
    },
  ],
  childTemplates: {
    figure: (i) =>
      `<met figure src="${RADAR(((i % 6) + 1) as 1)}" alt="Panel ${i + 1}" title="Panel ${i + 1}">`,
  },
};

export const carouselDocs: ComponentDocDescriptor = {
  name: "carousel",
  title: "Carousel",
  category: "Media",
  summary:
    "A slideshow of highlights - each slide an image with a title, a rich caption and an optional call-to-action link, with keyboard, swipe and autoplay navigation.",
  related: ["carousel-slide", "figure-grid", "figure"],
  presets: [
    {
      id: "highlights",
      title: "Rich-body captions",
      markup: `<met carousel label="Case study highlights" autoplay="false">
  <met carousel-slide src="${SYNOPTIC}" alt="Surface analysis" title="00Z surface analysis" href="https://example.org/case-study">A deepening low with a tightening pressure gradient - <strong>gale-force gusts</strong> expected along the coast.</met>
  <met carousel-slide src="${SATELLITE}" alt="Infrared composite" title="Infrared composite">Convective banding wrapping into the circulation centre.</met>
  <met carousel-slide src="${RADAR(5)}" alt="Base reflectivity" title="Base reflectivity">A bow echo tracking east-northeast at 45 kt.</met>
</met>`,
    },
    {
      id: "autoplay",
      title: "Autoplay",
      markup: `<met carousel label="Radar loop" autoplay-delay="4000">
  <met carousel-slide src="${RADAR(1)}" alt="Frame 1" title="Frame 1" caption="12:00 UTC"></met>
  <met carousel-slide src="${RADAR(2)}" alt="Frame 2" title="Frame 2" caption="12:10 UTC"></met>
  <met carousel-slide src="${RADAR(3)}" alt="Frame 3" title="Frame 3" caption="12:20 UTC"></met>
</met>`,
    },
    {
      id: "single",
      title: "Single slide with action",
      markup: `<met carousel label="Featured report" autoplay="false">
  <met carousel-slide src="${SYNOPTIC}" alt="Report cover" title="Final report" href="https://example.org/report" action-label="Read the full report" target="_blank">With one slide, arrows and dots are hidden automatically.</met>
</met>`,
    },
  ],
  quickStart: {
    id: "quick-start",
    title: "Two slides",
    markup: `<met carousel label="Highlights" autoplay="false">
  <met carousel-slide src="${SYNOPTIC}" alt="Surface analysis" title="Analysis">A deepening low over the North Sea.</met>
  <met carousel-slide src="${SATELLITE}" alt="Satellite image" title="Satellite">Cloud bands wrapping into the centre.</met>
</met>`,
  },
  examples: [
    {
      id: "attribute-captions",
      title: "Compact caption attribute",
      description:
        '`caption="..."` is the compact form; when a slide has both, its body text wins.',
      markup: `<met carousel label="Quick loop" autoplay="false">
  <met carousel-slide src="${RADAR(2)}" alt="Frame 1" title="Frame 1" caption="Caption written as an attribute."></met>
  <met carousel-slide src="${RADAR(4)}" alt="Frame 2" title="Frame 2" caption="Ignored">Body content takes priority.</met>
</met>`,
    },
    {
      id: "start-slide",
      title: "Starting on a later slide",
      markup: `<met carousel label="Timeline" autoplay="false" initial-slide="1">
  <met carousel-slide src="${RADAR(1)}" alt="Before" title="Before"></met>
  <met carousel-slide src="${RADAR(3)}" alt="Peak" title="Peak">Shown first.</met>
  <met carousel-slide src="${RADAR(6)}" alt="After" title="After"></met>
</met>`,
    },
  ],
  childTemplates: {
    "carousel-slide": (i) =>
      `<met carousel-slide src="${RADAR(((i % 6) + 1) as 1)}" alt="Slide ${i + 1}" title="Slide ${i + 1}">Caption for slide ${i + 1}.</met>`,
  },
};

export const carouselSlideDocs: ComponentDocDescriptor = {
  name: "carousel-slide",
  title: "Carousel slide",
  category: "Media",
  contextOf: "carousel",
  summary:
    "One slide of a carousel: an image, a title, a rich caption written as body content, and an optional call-to-action link. Only meaningful inside <met carousel>.",
  related: ["carousel"],
  controls: {
    caption: { type: "textarea", rows: 2 },
  },
  presets: [
    {
      id: "in-carousel",
      title: "Slide inside a carousel",
      markup: `<met carousel label="Slide demo" autoplay="false">
  <met carousel-slide src="${SYNOPTIC}" alt="Surface analysis" title="00Z surface analysis" href="https://example.org/case-study" action-label="Open the case study">A deepening low with a <strong>tightening</strong> pressure gradient.</met>
  <met carousel-slide src="${SATELLITE}" alt="Satellite" title="Second slide">Context slide.</met>
</met>`,
    },
  ],
  quickStart: {
    id: "quick-start",
    title: "A slide",
    markup: `<met carousel label="Example" autoplay="false">
  <met carousel-slide src="${SATELLITE}" alt="Satellite image" title="Infrared composite">Cloud bands wrapping into the centre.</met>
</met>`,
  },
  examples: [],
};

export const sliderDocs: ComponentDocDescriptor = {
  name: "slider",
  title: "Slider",
  category: "Media",
  summary:
    "A native, dependency-free slideshow that replaces the carousel: server-rendered slides, native touch scrolling, six variants (classic, hero, gallery, cards, thumbs, editorial), keyboard and autoplay navigation.",
  related: ["slide", "carousel", "figure-grid", "figure"],
  presets: [
    {
      id: "classic",
      title: "Classic (the carousel's look)",
      markup: `<met slider label="Case study highlights">
  <met slide src="${SYNOPTIC}" alt="Surface analysis" title="00Z surface analysis" href="https://example.org/case-study">A deepening low with a tightening pressure gradient - <strong>gale-force gusts</strong> expected along the coast.</met>
  <met slide src="${SATELLITE}" alt="Infrared composite" title="Infrared composite">Convective banding wrapping into the circulation centre.</met>
  <met slide src="${RADAR(5)}" alt="Base reflectivity" title="Base reflectivity">A bow echo tracking east-northeast at 45 kt.</met>
</met>`,
    },
    {
      id: "autoplay",
      title: "Hero: a page opener that plays by itself",
      markup: `<met slider label="Project highlights" variant="hero" autoplay autoplay-delay="6000">
  <met slide src="${SATELLITE}" alt="Infrared composite of a mid-latitude cyclone" eyebrow="Field campaign" title="Storms seen from above" href="https://example.org/campaign">Six weeks of radar and satellite observations over the North Sea.</met>
  <met slide src="${RADAR(3)}" alt="Radar reflectivity mosaic" eyebrow="Data" title="Open radar archive" href="https://example.org/data">Ten years of quality-controlled composites, free to download.</met>
  <met slide src="${SYNOPTIC}" alt="Surface analysis chart" eyebrow="Workshop" title="Nowcasting workshop">Two days on blending radar extrapolation with model forecasts.</met>
</met>`,
    },
    {
      id: "cards",
      title: "Cards, several at a time",
      markup: `<met slider label="Projects" variant="cards">
  <met slide src="${RADAR(1)}" alt="Radar reflectivity" eyebrow="Project P1" title="Polarimetric rainfall estimation" href="https://example.org/p1">Quantitative precipitation estimation with polarimetric radar networks.</met>
  <met slide src="${SATELLITE}" alt="Satellite composite" eyebrow="Project P2" title="Satellite-radar fusion" href="https://example.org/p2">Merging geostationary imagery with ground radar for gap-free fields.</met>
  <met slide src="${SYNOPTIC}" alt="Surface analysis" eyebrow="Project P3" title="Convective nowcasting" href="https://example.org/p3">Seamless forecasts for the first six hours.</met>
  <met slide src="${RADAR(4)}" alt="Radar loop frame" eyebrow="Project P4" title="Urban flash floods" href="https://example.org/p4">Street-scale flood warnings from radar rainfall.</met>
</met>`,
    },
  ],
  quickStart: {
    id: "quick-start",
    title: "Two slides",
    markup: `<met slider label="Highlights">
  <met slide src="${SYNOPTIC}" alt="Surface analysis" title="Analysis">A deepening low over the North Sea.</met>
  <met slide src="${SATELLITE}" alt="Satellite image" title="Satellite">Cloud bands wrapping into the centre.</met>
</met>`,
  },
  examples: [
    {
      id: "gallery",
      title: "Gallery: photographs, never cropped",
      markup: `<met slider label="Campaign photographs" variant="gallery">
  <met slide src="${SATELLITE}" alt="Infrared composite" title="Infrared composite">Meteosat, 12:00 UTC.</met>
  <met slide src="${RADAR(2)}" alt="Radar reflectivity" title="Reflectivity">The X-band radar on the roof of the institute.</met>
  <met slide src="${SYNOPTIC}" alt="Surface analysis" title="Surface analysis">The synoptic situation on the first day.</met>
</met>`,
    },
    {
      id: "thumbs",
      title: "Thumbnail strip",
      markup: `<met slider label="Radar loop" variant="thumbs">
  <met slide src="${RADAR(1)}" alt="Reflectivity at 12:00 UTC" title="12:00 UTC">Cells form along the sea-breeze front.</met>
  <met slide src="${RADAR(3)}" alt="Reflectivity at 12:20 UTC" title="12:20 UTC">The line organises.</met>
  <met slide src="${RADAR(5)}" alt="Reflectivity at 12:40 UTC" title="12:40 UTC">A bow echo moves inland.</met>
  <met slide src="${RADAR(6)}" alt="Reflectivity at 12:50 UTC" title="12:50 UTC">The system decays.</met>
</met>`,
    },
    {
      id: "editorial",
      title: "Editorial split",
      markup: `<met slider label="Stories" variant="editorial">
  <met slide src="${SYNOPTIC}" alt="Surface analysis" eyebrow="Case study" title="Anatomy of a winter storm" href="https://example.org/case-study">How a shallow wave over the Atlantic deepened by 30 hPa in a day, and what the radar network saw as it came ashore.</met>
  <met slide src="${SATELLITE}" alt="Satellite composite" eyebrow="Imagery" title="Reading the cloud bands" href="https://example.org/imagery">A short guide to the features forecasters look for in infrared composites.</met>
</met>`,
    },
    {
      id: "phone-preset",
      title: "A different design on phones",
      markup: `<met slider label="Stories" variant="editorial" mobile-variant="cards">
  <met slide src="${SYNOPTIC}" alt="Surface analysis" eyebrow="Case study" title="Anatomy of a winter storm" href="https://example.org/case-study">How a shallow wave over the Atlantic deepened by 30 hPa in a day.</met>
  <met slide src="${SATELLITE}" alt="Satellite composite" eyebrow="Imagery" title="Reading the cloud bands" href="https://example.org/imagery">The features forecasters look for in infrared composites.</met>
  <met slide src="${RADAR(3)}" alt="Radar reflectivity" eyebrow="Radar" title="A squall line comes ashore" href="https://example.org/radar">What the network saw, minute by minute.</met>
</met>`,
    },
    {
      id: "styled",
      title: "Square, flat and outlined, in a brand color",
      markup: `<met slider label="Projects" variant="cards" radius="4" shadow="none" border="subtle" accent-color="#047857">
  <met slide src="${SYNOPTIC}" alt="Surface analysis" eyebrow="Project A" title="Winter storms" href="https://example.org/a">How shallow waves deepen over the Atlantic.</met>
  <met slide src="${SATELLITE}" alt="Satellite composite" eyebrow="Project B" title="Cloud bands" href="https://example.org/b">Reading infrared composites.</met>
  <met slide src="${RADAR(3)}" alt="Radar reflectivity" eyebrow="Project C" title="Squall lines" href="https://example.org/c">What the radar network sees.</met>
</met>`,
    },
    {
      id: "start-slide",
      title: "Starting on a later slide",
      markup: `<met slider label="Timeline" initial-slide="1">
  <met slide src="${RADAR(1)}" alt="Before" title="Before"></met>
  <met slide src="${RADAR(3)}" alt="Peak" title="Peak">Shown first.</met>
  <met slide src="${RADAR(6)}" alt="After" title="After"></met>
</met>`,
    },
  ],
  childTemplates: {
    slide: (i) =>
      `<met slide src="${RADAR(((i % 6) + 1) as 1)}" alt="Slide ${i + 1}" title="Slide ${i + 1}">Caption for slide ${i + 1}.</met>`,
  },
};

export const slideDocs: ComponentDocDescriptor = {
  name: "slide",
  title: "Slide",
  category: "Media",
  contextOf: "slider",
  summary:
    "One slide of a slider: an image, an optional eyebrow, badge and title, a rich caption written as body content, and an optional call-to-action link. Only meaningful inside <met slider>.",
  related: ["slider"],
  controls: {
    caption: { type: "textarea", rows: 2 },
  },
  presets: [
    {
      id: "in-slider",
      title: "Slide inside a slider",
      markup: `<met slider label="Slide demo">
  <met slide src="${SYNOPTIC}" alt="Surface analysis" title="00Z surface analysis" href="https://example.org/case-study" action-label="Open the case study">A deepening low with a <strong>tightening</strong> pressure gradient.</met>
  <met slide src="${SATELLITE}" alt="Satellite" title="Second slide">Context slide.</met>
</met>`,
    },
  ],
  quickStart: {
    id: "quick-start",
    title: "A slide",
    markup: `<met slider label="Example">
  <met slide src="${SATELLITE}" alt="Satellite image" title="Infrared composite">Cloud bands wrapping into the centre.</met>
</met>`,
  },
  examples: [],
};
