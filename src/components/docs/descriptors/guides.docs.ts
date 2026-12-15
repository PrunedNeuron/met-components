import type { DocExample } from "./types";

/**
 * Examples shown on the guide pages (Recipes, Case Studies) - authored as
 * DokuWiki markup like every component example, so their live result,
 * HTML and React code all come from the one shared pipeline and every one
 * is verified against the real PHP renderer by the differential fixtures.
 * (Converted from the pages' former hand-paired markup + React demos,
 * which had drifted apart.)
 */
export const GUIDE_EXAMPLES: Record<string, DocExample[]> = {
  recipes: [
    {
      id: "a-case-study-figure-with-an-equation-in-its-caption",
      title: "A case-study figure with an equation in its caption",
      markup: `<met figure
  src="samples/synoptic-chart.svg"
  title="Fig. 2"
  caption="Surface potential temperature $\\theta = T(p_0/p)^{R_d/c_p}$, contoured at 2 K intervals."
  width="700"
  modifiers="card"
  caption-align="center">`,
    },
    {
      id: "a-field-campaign-photo-gallery",
      title: "A field-campaign photo gallery",
      markup: `<met figure-grid
  images='[
    {"src":"samples/radar-1.svg","alt":"Radiosonde launch","caption":"Pre-launch balloon inflation."},
    {"src":"samples/radar-2.svg","alt":"Radiosonde launch","caption":"Release."},
    {"src":"samples/radar-3.svg","alt":"Field station","caption":"Automatic weather station, north site."}
  ]'
  columns="3"
  modifiers="outline"
  lightbox
  zoomable>`,
    },
    {
      id: "comparing-model-runs-or-ensemble-members",
      title: "Comparing model runs or ensemble members",
      markup: `<met figure-grid
  images='[{"src":"samples/radar-4.svg","title":"2.8 km"},{"src":"samples/radar-5.svg","title":"1.0 km"},{"src":"samples/radar-6.svg","title":"0.5 km"}]'
  layout="row"
  modifiers="card">`,
    },
    {
      id: "a-vertical-profile-alongside-discussion-text",
      title: "A vertical profile alongside discussion text",
      markup: `<met figure
  src="samples/sounding-profile.svg"
  title="12 UTC sounding"
  caption="A well-mixed boundary layer up to 850 hPa, capped by a temperature inversion."
  modifiers="side card">`,
    },
    {
      id: "a-dense-multi-panel-appendix-figure",
      title: "A dense multi-panel appendix figure",
      markup: `<met figure src="samples/radar-1.svg" title="A1" modifiers="quiet" caption-overlay="always" radius="8">`,
    },
    {
      id: "a-dense-multi-panel-appendix-figure-2",
      title: "A dense multi-panel appendix figure (2)",
      markup: `<met figure src="samples/radar-2.svg" title="A2" modifiers="quiet" caption-overlay="always" radius="8">`,
    },
    {
      id: "a-dense-multi-panel-appendix-figure-3",
      title: "A dense multi-panel appendix figure (3)",
      markup: `<met figure src="samples/radar-3.svg" title="A3" modifiers="quiet" caption-overlay="always" radius="8">`,
    },
    {
      id: "a-dense-multi-panel-appendix-figure-4",
      title: "A dense multi-panel appendix figure (4)",
      markup: `<met figure src="samples/radar-4.svg" title="A4" modifiers="quiet" caption-overlay="always" radius="8">`,
    },
    {
      id: "linking-and-inline-math-in-running-prose",
      title: "Linking and inline math in running prose",
      markup: `<met figure
  src="samples/synoptic-chart.svg"
  caption='Precipitation rate exceeds the $P > 10\\,\\mathrm{mm\\,h^{-1}}$ threshold along the frontal band; see <a href="https://example.org/methods">methodology</a>. Data: https://example.org/data.csv'>`,
    },
    {
      id: "a-responsive-hero-figure-for-a-case-study",
      title: "A responsive hero figure for the top of a case-study page",
      markup: `<met figure
  src="samples/satellite-view.svg"
  srcset="samples/satellite-view-480.svg 480w, samples/satellite-view-900.svg 900w, samples/satellite-view-1600.svg 1600w"
  sizes="(min-width: 900px) 800px, 100vw"
  fetch-priority="high"
  title="Fig. 1"
  caption="GOES-16 ABI composite at case-study onset."
  width="800">`,
    },
    {
      id: "keep-a-data-plot-pixel-exact",
      title: "Keep a data plot pixel-exact",
      markup: `<met figure
  src="samples/sounding-profile.svg"
  image-fidelity="lossless"
  title="Fig. 3"
  caption="Retrieved temperature profile; thin isotherms must stay crisp.">`,
    },
    {
      id: "serve-one-image-exactly-as-uploaded",
      title: "Serve one image exactly as uploaded",
      markup: `<met figure
  src="samples/radar-5.svg"
  image-optimize="off"
  title="Fig. 4"
  caption="The calibration target, delivered byte for byte as uploaded.">`,
    },
    {
      id: "a-light-thumbnail-with-a-full-resolution-lightbox",
      title: "A light thumbnail with a full-resolution lightbox image",
      markup: `<met figure
  src="samples/radar-5.svg"
  full-src="samples/radar-6.svg"
  title="LIMRAD94 antenna"
  caption="Click to inspect the full-resolution frame."
  lightbox
  zoomable>`,
    },
    {
      id: "full-attribution-source-credit-and-license",
      title: "Full attribution: source, credit, and license together",
      markup: `<met figure
  src="samples/satellite-view.svg"
  title="GOES-16 ABI"
  caption="Convective initiation over the Great Plains."
  source="NOAA/NESDIS"
  credit="CIRA/RAMMB"
  license='<a href="https://creativecommons.org/publicdomain/zero/1.0/">CC0 1.0</a>'
  modifiers="card"
  width="320">`,
    },
    {
      id: "the-modifiers-string-and-discrete-props-are-two",
      title:
        'The modifiers="..." string and discrete props are two spellings of one thing',
      markup: `<met figure src="samples/radar-1.svg" title="Fig. 1" caption="Same result either way." variant="card" position="side">`,
    },
    {
      id: "the-modifiers-string-and-discrete-props-are-two-2",
      title:
        'The modifiers="..." string and discrete props are two spellings of one thing (2)',
      markup: `<met figure src="samples/radar-1.svg" title="Fig. 1" caption="Same result either way." modifiers="card side">`,
    },
    {
      id: "legacy-props-click-action-and-zoom-pan",
      title: "Still-supported legacy props: clickAction and zoomPan",
      markup: `<met figure src="samples/sounding-profile.svg" click-action="lightbox" zoom-pan>`,
    },
    {
      id: "fit-s-legacy-attribute-values",
      title: "fit's legacy attribute values",
      markup: `<met figure src="samples/synoptic-chart.svg" fit="natural" ratio="1/1" modifiers="card">`,
    },
    {
      id: "fit-s-legacy-attribute-values-2",
      title: "fit's legacy attribute values (2)",
      markup: `<met figure src="samples/synoptic-chart.svg" fit="fit" ratio="1/1" modifiers="card">`,
    },
    {
      id: "controlling-the-lightbox-caption",
      title: "Controlling the lightbox caption",
      markup: `<met figure src="samples/satellite-view.svg" title="Fig. 1" caption="On-page caption, not shown in the lightbox by default." lightbox modifiers="card">`,
    },
    {
      id: "controlling-the-lightbox-caption-2",
      title: "Controlling the lightbox caption (2)",
      markup: `<met figure src="samples/satellite-view.svg" title="Fig. 1" caption="Now visible in the lightbox too." lightbox show-lightbox-caption modifiers="card">`,
    },
    {
      id: "controlling-the-lightbox-caption-3",
      title: "Controlling the lightbox caption (3)",
      markup: `<met figure src="samples/satellite-view.svg" title="Fig. 1" caption="Short on-page caption." lightbox-caption="A longer, more technical caption shown only at full resolution in the lightbox." lightbox show-lightbox-caption modifiers="card">`,
    },
    {
      id: "controlling-the-lightbox-caption-4",
      title: "Controlling the lightbox caption (4)",
      markup: `<met figure src="samples/satellite-view.svg" title="Fig. 1" caption="Never shown in the lightbox, no matter what." lightbox-caption="false" show-lightbox-caption lightbox modifiers="card">`,
    },
    {
      id: "controlling-the-lightbox-caption-5",
      title: "Controlling the lightbox caption (5)",
      markup: `<met figure-grid images='[{"src":"samples/satellite-view.svg","title":"Fig. 1","caption":"Not shown in the gallery lightbox by default — same as standalone Figure."}]' columns="1" modifiers="card" lightbox>`,
    },
    {
      id: "controlling-the-lightbox-caption-6",
      title: "Controlling the lightbox caption (6)",
      markup: `<met figure-grid images='[{"src":"samples/satellite-view.svg","title":"Fig. 1","caption":"Now shown, explicitly opted in.","showLightboxCaption":true}]' columns="1" modifiers="card" lightbox>`,
    },
    {
      id: "a-figure-with-no-src-at-all",
      title: "A figure with no src at all",
      markup: `<met figure src="" title="Fig. 1" caption="This figure's src was left blank." modifiers="card">`,
    },
    {
      id: "a-gallery-with-zero-images",
      title: "A gallery with zero images",
      markup: `<met figure-grid images='[]'>`,
    },
    {
      id: "two-entries-with-the-exact-same-src",
      title: "Two entries with the exact same src",
      markup: `<met figure-grid
  images='[{"src":"samples/radar-2.svg#a","title":"Before"},{"src":"samples/radar-2.svg#b","title":"After"}]'
  columns="2"
  modifiers="outline">`,
    },
    {
      id: "columns-0-or-a-negative-column-count",
      title: "columns={0} or a negative column count",
      markup: `<met figure-grid images='[{"src":"samples/radar-3.svg"},{"src":"samples/radar-4.svg"},{"src":"samples/radar-5.svg"},{"src":"samples/radar-6.svg"}]' columns="0" modifiers="outline">`,
    },
    {
      id: "columns-0-or-a-negative-column-count-2",
      title: "columns={0} or a negative column count (2)",
      markup: `<met figure-grid images='[{"src":"samples/radar-3.svg"},{"src":"samples/radar-4.svg"},{"src":"samples/radar-5.svg"},{"src":"samples/radar-6.svg"}]' columns="-2" modifiers="outline">`,
    },
    {
      id: "an-unsupported-modifiers-token-or-variant-value",
      title: "An unsupported modifiers token or variant value",
      markup: `<met figure-grid images='[{"src":"samples/radar-1.svg","alt":""},{"src":"samples/radar-2.svg","alt":""},{"src":"samples/radar-3.svg","alt":""}]' columns="3" variant="quiet">`,
    },
    {
      id: "a-viewbox-only-svg-with-fit-original",
      title: 'A viewBox-only SVG with fit="original"',
      markup: `<met figure src="samples/viewbox-only.svg" title="No intrinsic size" caption="This SVG has viewBox but no width/height attributes." fit="original" width="320" modifiers="card">`,
    },
    {
      id: "extreme-aspect-ratios",
      title: "Extreme aspect ratios",
      markup: `<met figure src="samples/satellite-view.svg" title="Wide swath" width="320" modifiers="card">`,
    },
    {
      id: "extreme-aspect-ratios-2",
      title: "Extreme aspect ratios (2)",
      markup: `<met figure src="samples/sounding-profile.svg" title="Deep profile" width="120" modifiers="card">`,
    },
    {
      id: "a-gallery-with-a-single-image",
      title: "A gallery with a single image",
      markup: `<met figure-grid
  images='[{"src":"samples/radar-4.svg","title":"Only frame","caption":"No prev/next or counter — nothing to navigate to."}]'
  columns="1"
  modifiers="card"
  lightbox>`,
    },
    {
      id: "more-columns-than-images",
      title: "More columns than images",
      markup: `<met figure-grid images='[{"src":"samples/radar-5.svg","alt":""},{"src":"samples/radar-6.svg","alt":""}]' columns="5" modifiers="outline">`,
    },
    {
      id: "layout-row-with-a-per-image-height-override",
      title: 'layout="row" with a per-image height override',
      markup: `<met figure-grid
  images='[{"src":"samples/radar-4.svg","title":"2.8 km"},{"src":"samples/radar-5.svg","title":"1.0 km (highlighted)","height":220},{"src":"samples/radar-6.svg","title":"0.5 km"}]'
  layout="row"
  modifiers="card">`,
    },
    {
      id: "a-literal-dollar-sign-next-to-math",
      title: "A literal dollar sign next to math",
      markup: `<met figure src="samples/radar-1.svg" caption="The replacement sensor cost $500 total." modifiers="outline">`,
    },
    {
      id: "a-literal-dollar-sign-next-to-math-2",
      title: "A literal dollar sign next to math (2)",
      markup: `<met figure src="samples/radar-1.svg" caption="The replacement sensor cost $500 and saved $5,000 over the old one." modifiers="outline">`,
    },
    {
      id: "attempted-html-injection-is-sanitized",
      title: "Attempted HTML injection is sanitized, not blocked with an error",
      markup: `<met figure src="samples/radar-2.svg" caption="Observed rainfall totals<script>alert(1)</script> for the event." modifiers="card">`,
    },
    {
      id: "auto-linkified-urls-and-hand-written-links",
      title: "Auto-linkified URLs coexist with hand-written links",
      markup: `<met figure
  src="samples/synoptic-chart.svg"
  caption='See the <a href="https://example.org/methodology">methodology write-up</a> for the retrieval algorithm; raw data at https://example.org/data/2024-06-14.nc.'
  width="420"
  modifiers="card">`,
    },
    {
      id: "portable-degree-symbols-circ-over-degree",
      title: "Portable degree symbols: ^\\circ over \\degree",
      markup: `<met figure src="samples/synoptic-chart.svg" caption="Surface temperature reached $12^\\circ\\mathrm{C}$ by 1500 UTC." modifiers="outline">`,
    },
    {
      id: "portable-degree-symbols-circ-over-degree-2",
      title: "Portable degree symbols: ^\\circ over \\degree (2)",
      markup: `<met figure src="samples/synoptic-chart.svg" caption="Surface temperature reached $12\\degree\\mathrm{C}$ by 1500 UTC." modifiers="outline">`,
    },
    {
      id: "mixing-inline-and-display-math-in-one-caption",
      title: "Mixing inline and display math in one caption",
      markup: `<met figure
  src="samples/synoptic-chart.svg"
  caption="Assuming geostrophic balance $\\left(f\\mathbf{V_g} = \\frac{1}{\\rho}\\hat{\\mathbf{k}} \\times \\nabla p\\right)$, the full momentum balance including ageostrophic effects is $$\\frac{D\\mathbf{V}}{Dt} = -\\frac{1}{\\rho}\\nabla p - f\\hat{\\mathbf{k}} \\times \\mathbf{V}$$ which reduces to the geostrophic case when acceleration is negligible."
  caption-align="left"
  width="480"
  modifiers="card">`,
    },
    {
      id: "the-alt-text-fallback-chain",
      title: "The alt text fallback chain",
      markup: `<met figure src="samples/radar-3.svg" alt="Radiosonde launch, 12 UTC" title="Fig. 1" caption="A different, shorter caption." modifiers="outline">`,
    },
    {
      id: "the-alt-text-fallback-chain-2",
      title: "The alt text fallback chain (2)",
      markup: `<met figure src="samples/radar-3.svg" title="Fig. 1" caption="This caption text is what a screen reader announces." modifiers="outline">`,
    },
    {
      id: "a-citation-ready-quiet-figure",
      title: "A citation-ready quiet figure",
      markup: `<met figure
  src="samples/synoptic-chart.svg"
  title="Fig. 1"
  caption="Surface analysis, 1200 UTC 14 June 2024."
  modifiers="quiet"
  width="420">`,
    },
  ],
  "bibliography-system": [
    {
      id: "three-ways",
      title: "Three ways to write a reference",
      description:
        'The first entry is metadata only: the server writes it. The second is plain text with `extract="auto"`: its fields are read from the text and, because nothing would be lost, it is shown formatted. The third is text with one correcting attribute: `volume` fixes the typo, and the rest is still read from the text.',
      markup: `As shown by <met cite ref="grabowski-2014">, <met cite ref="chen-2021"> and <met cite ref="frech-2017">.

<met bibliography label="References" extract="auto">
<met reference id="grabowski-2014" authors="Grabowski, W. W." year="2014" publication-title="Extracting microphysical impacts in large-eddy simulations of shallow convection" container-title="Journal of the Atmospheric Sciences" volume="71" pages="4493–4499" doi="10.1175/JAS-D-14-0231.1">
</met>
<met reference id="chen-2021">
Chen, J.-Y., S. Trömel, A. Ryzhkov, and C. Simmer, 2021: Assessing the benefits of specific attenuation for quantitative precipitation estimation with a C-band radar network. Journal of Hydrometeorology, 22, 2617–2631, [[https://doi.org/10.1175/JHM-D-20-0299.1]].
</met>
<met reference id="frech-2017" volume="34">
Frech, M., M. Hagen, and T. Mammen, 2017: Monitoring the absolute calibration of a polarimetric weather radar. Journal of Atmospheric and Oceanic Technology, 3, 599–615, [[https://doi.org/10.1175/JTECH-D-16-0076.1]].
</met>
</met>`,
    },
    {
      id: "kept-bodies",
      title: "What carries over, and what keeps the text",
      description:
        "The first three entries are constructed from the fields read from their text, with `container-style` applied: a note no field holds (`residual`) is carried in before the links, the PMID is printed beside the DOI, and the subscript stays on H₂O. The last keeps its text: italics inside a journal already set in italics would not show (`markup:i`).",
      markup: `<met bibliography label="References" extract="auto" variant="plain">
<met reference id="kneifel-2020">
Kneifel, S., and D. Moisseev, 2020: Long-term statistics of riming in nonconvective clouds derived from ground-based Doppler cloud radar observations. J. Atmos. Sci., 77, 3495–3508. Data available on request from the first author.
</met>
<met reference id="shima-2009">
Shima, S., K. Kusano, A. Kawano, T. Sugiyama, and S. Kawahara, 2009: The super-droplet method for the numerical simulation of clouds and precipitation. Q. J. R. Meteorol. Soc., 135, 1307–1320, [[https://doi.org/10.1002/qj.441]], PMID: 19000000.
</met>
<met reference id="smith-2020">
Smith, J., 2020: Measuring H<sub>2</sub>O vapour with radar. Atmos. Meas. Tech., 13, 1–10.
</met>
<met reference id="frech-italic">
Frech, M., M. Hagen, and T. Mammen, 2017: Monitoring the absolute calibration of a polarimetric weather radar. //J. Atmos.// Oceanic Technol., 34, 599–615.
</met>
</met>`,
    },
    {
      id: "manual",
      title: "Always the authored text",
      description:
        '`content-source="manual"` shows the body even when it could be generated. Extraction still runs, so the citation label comes from the text.',
      markup: `As in <met cite ref="chen-manual">.

<met bibliography label="References" extract="auto" content-source="manual">
<met reference id="chen-manual">
Chen, J.-Y., S. Trömel, A. Ryzhkov, and C. Simmer, 2021: Assessing the benefits of specific attenuation for quantitative precipitation estimation with a C-band radar network. //Journal of Hydrometeorology//, 22, 2617–2631.
</met>
</met>`,
    },
    {
      id: "enhanced",
      title: "The authored text, formatted",
      description:
        '`content-source="enhanced"` keeps the authored wording and order, and formats only what was recognised: the journal in `container-style` and a bare `doi:` as a link. The body itself is never changed.',
      markup: `<met bibliography label="References" extract="auto">
<met reference id="belleflamme2023" content-source="enhanced">
Belleflamme, A., Goergen, K., Kollet, S., and Shrestha, P., 2023: Hydrological forecasting at impact scale: the integrated ParFlow hydrological model at 0.6 km for climate resilient water resource management over Germany. Front. Water, 5:1183642, doi:10.3389/frwa.2023.1183642
</met>
</met>`,
    },
    {
      id: "lists",
      title: "A DokuWiki list as a bibliography",
      description:
        "Each top-level item of a plain list inside a bibliography is a reference, read like a `<met reference>`; an item with a nested list is kept as written. Listed entries are anonymous: give an entry an `id` with `<met reference>` to cite it.",
      markup: `<met bibliography label="References" extract="auto">
  * Seifert, A., and K. D. Beheng, 2006: A two-moment cloud microphysics parameterization for mixed-phase clouds. Part 1: Model description. //Meteorology and Atmospheric Physics//, 92, 45–66, [[https://doi.org/10.1007/s00703-005-0112-4]].
  * Kneifel, S., & Moisseev, D. (2020). Long-term statistics of riming in nonconvective clouds derived from ground-based Doppler cloud radar observations. //Journal of the Atmospheric Sciences//, 77(10), 3495–3508.
<met reference id="frech2017">
Frech, M., M. Hagen, and T. Mammen, 2017: Monitoring the absolute calibration of a polarimetric weather radar. Journal of Atmospheric and Oceanic Technology, 34, 599–615.
</met>
</met>`,
    },
    {
      id: "ordered-lists",
      title: "An ordered list keeps its numbers",
      description:
        "A wholly plain ordered list is read as references, like an unordered one. An ordered list that mixes plain entries with an item holding a nested list stays exactly as written, so no item is renumbered.",
      markup: `<met bibliography label="Ordered, all plain" extract="auto">
  - Seifert, A., and K. D. Beheng, 2006: A two-moment cloud microphysics parameterization for mixed-phase clouds. Part 1: Model description. //Meteorology and Atmospheric Physics//, 92, 45–66.
  - Grabowski, W. W., 2014: Extracting microphysical impacts in large-eddy simulations of shallow convection. //Journal of the Atmospheric Sciences//, 71, 4493–4499.
</met>

<met bibliography label="Ordered, mixed" extract="auto">
  - Seifert, A., and K. D. Beheng, 2006: A two-moment cloud microphysics parameterization for mixed-phase clouds. Part 1: Model description. //Meteorology and Atmospheric Physics//, 92, 45–66.
  - Model descriptions
    - ICON documentation, Deutscher Wetterdienst.
  - Grabowski, W. W., 2014: Extracting microphysical impacts in large-eddy simulations of shallow convection. //Journal of the Atmospheric Sciences//, 71, 4493–4499.
</met>`,
    },
    {
      id: "enhanced-container",
      title: "Only the journal is formatted, never a name in the title",
      description:
        "In the enhanced view the journal is formatted only where it stands once, outside the work title. In the second entry the journal name is part of the title, so it stays as written.",
      markup: `<met bibliography label="References" extract="auto" content-source="enhanced">
<met reference id="enh-journal">
Chen, J.-Y., S. Trömel, A. Ryzhkov, and C. Simmer, 2021: Assessing the benefits of specific attenuation for quantitative precipitation estimation with a C-band radar network. Journal of Hydrometeorology, 22, 2617–2631, doi:10.1175/JHM-D-20-0299.1
</met>
<met reference id="enh-title" container-title="Journal of Climate">
Doe, J., 2020: Fifty years of the Journal of Climate. doi:10.1234/abc
</met>
</met>`,
    },
    {
      id: "conventions",
      title: "Citation conventions it reads",
      description:
        "Department/AMS style (`Authors, Year: Title. Journal, Volume, Pages`), APA (`(Year).`), Harvard (`Year.` after the authors) and Vancouver (`Surname Initials, ...`, `Year;Volume(Issue):Pages`). Each entry is read into the same fields and generated in the bibliography's one style.",
      markup: `<met bibliography label="One style for every convention" extract="auto" variant="plain">
<met reference id="conv-ams">
Frech, M., M. Hagen, and T. Mammen, 2017: Monitoring the absolute calibration of a polarimetric weather radar. Journal of Atmospheric and Oceanic Technology, 34, 599–615.
</met>
<met reference id="conv-apa">
Kneifel, S., & Moisseev, D. (2020). Long-term statistics of riming in nonconvective clouds derived from ground-based Doppler cloud radar observations. Journal of the Atmospheric Sciences, 77(10), 3495–3508.
</met>
<met reference id="conv-harvard">
Grabowski, W.W. and Morrison, H., 2016. Untangling microphysical impacts on deep convection applying a novel modeling methodology. Journal of the Atmospheric Sciences, 73(9), pp.3749–3770.
</met>
<met reference id="conv-vancouver">
Smith J, Doe AB. Radar meets lidar. Atmos Res. 2020;245(3):105-20.
</met>
</met>`,
    },
    {
      id: "entry-types",
      title: "Entry types inferred from the text",
      description:
        'The type decides how the entry is formatted, cited and exported. The chapter (`In: Editors (Eds.), Book`), the book (publisher and ISBN) and the preprint (arXiv identifier) are generated. The thesis and the dataset are typed too (`phdthesis`, `dataset`, visible in their exports), but keep their text: a generated entry would drop the words "Ph.D. thesis" and "[Data set]".',
      markup: `<met bibliography label="Types" extract="auto" variant="plain" exports="bibtex ris csl" actions="always">
<met reference id="type-chapter">
Ryzhkov, A., and D. Zrnić, 2019: Polarimetric microphysics. In: Bringi, V. N., and M. Thurai (Eds.), Radar Meteorology, Springer, 123-145.
</met>
<met reference id="type-book">
Bringi, V. N., and V. Chandrasekar, 2001: Polarimetric Doppler Weather Radar: Principles and Applications. Cambridge University Press, ISBN 978-0-521-62384-1.
</met>
<met reference id="type-preprint">
Ockenfuß, P., and S. Kneifel, 2024: Riming from ground-based radar spectra. arXiv:2401.01234.
</met>
<met reference id="type-thesis">
Trömel, S., 2008: Rainfall estimation with polarimetric radar. Ph.D. thesis, University of Bonn, 150 pp.
</met>
<met reference id="type-dataset">
Maahn, M., V. Ettrichrätz, and I. Steinke, 2024: VISSS raw data from SAIL at Gothic [Data set]. Zenodo. [[https://doi.org/10.5281/zenodo.1234567]]
</met>
</met>`,
    },
    {
      id: "statuses",
      title: "Unpublished work: statuses",
      description:
        "`in press`, `submitted`, `accepted`, `in review` and `in preparation` are read as a status. A work with a status but no year is cited with the status (`Seifert et al., submitted`).",
      markup: `Squall lines <met cite ref="seifert-sub">, riming <met cite ref="vonterzi-press">.

<met bibliography label="References" extract="auto" variant="plain">
<met reference id="seifert-sub">
Seifert, A., F. Jakub, C. Siewert, L. von Terzi, and S. Kneifel: Lagrangian particle simulations of an idealized deep convective squall line, submitted to Tellus.
</met>
<met reference id="vonterzi-press">
von Terzi, L., J. Dias Neto, D. Ori, A. Myagkov, and S. Kneifel, 2022: Ice microphysical processes in the dendritic growth layer. Atmos. Chem. Phys., in press.
</met>
</met>`,
    },
    {
      id: "doi-link",
      title: "A DOI read from a link",
      description:
        'A DOI is found in the text or in a link target, even when the link text is just "doi". A descriptive link text stays part of the entry.',
      markup: `<met bibliography label="References" extract="auto" variant="plain">
<met reference id="doi-link">
Grabowski, W. W., 2015: Untangling microphysical impacts on deep convection applying a novel modeling methodology. Journal of the Atmospheric Sciences, 72, 2446–2464, [[https://doi.org/10.1175/JAS-D-14-0307.1|doi]].
</met>
</met>`,
    },
    {
      id: "year-correction",
      title: "Correcting the year",
      description:
        '`year="2020"` overrides the year in the text, and the entry, the citation label and the exports all use 2020.',
      markup: `CR-SIM <met cite ref="oue-2020">.

<met bibliography label="References" extract="auto" variant="plain" exports="bibtex csl" actions="always">
<met reference id="oue-2020" year="2020">
Oue, M., A. Tatarevic, P. Kollias, D. Wang, K. Yu, and A. M. Vogelmann, 2021: The Cloud-resolving model Radar SIMulator (CR-SIM) Version 3.3. Geosci. Model Dev., 13, 1975–1998.
</met>
</met>`,
    },
    {
      id: "author-styles",
      title: "Author styles",
      description:
        "`author-style` sets how generated entries print names: `meteo` (default, first author inverted), `surname-first`, `initials-first` and `full-name`.",
      markup: `<met bibliography label="Author styles" variant="plain" numbered="false">
<met reference id="as-meteo" author-style="meteo" authors="Kneifel, Stefan; Moisseev, Dmitri; von Terzi, Leonie" year="2020" publication-title="Riming statistics" container-title="J. Atmos. Sci." volume="77">
</met>
<met reference id="as-surname" author-style="surname-first" authors="Kneifel, Stefan; Moisseev, Dmitri; von Terzi, Leonie" year="2020" publication-title="Riming statistics" container-title="J. Atmos. Sci." volume="77">
</met>
<met reference id="as-initials" author-style="initials-first" authors="Kneifel, Stefan; Moisseev, Dmitri; von Terzi, Leonie" year="2020" publication-title="Riming statistics" container-title="J. Atmos. Sci." volume="77">
</met>
<met reference id="as-full" author-style="full-name" authors="Kneifel, Stefan; Moisseev, Dmitri; von Terzi, Leonie" year="2020" publication-title="Riming statistics" container-title="J. Atmos. Sci." volume="77">
</met>
</met>`,
    },
    {
      id: "author-conjunctions",
      title: "Joining the last author",
      description:
        "`author-conjunction`: `and` (default), `ampersand` or `none`.",
      markup: `<met bibliography label="Conjunctions" variant="plain" numbered="false">
<met reference id="ac-and" author-conjunction="and" authors="Frech, M.; Hagen, M.; Mammen, T." year="2017" publication-title="Radar calibration" container-title="J. Atmos. Oceanic Technol." volume="34">
</met>
<met reference id="ac-amp" author-conjunction="ampersand" authors="Frech, M.; Hagen, M.; Mammen, T." year="2017" publication-title="Radar calibration" container-title="J. Atmos. Oceanic Technol." volume="34">
</met>
<met reference id="ac-none" author-conjunction="none" authors="Frech, M.; Hagen, M.; Mammen, T." year="2017" publication-title="Radar calibration" container-title="J. Atmos. Oceanic Technol." volume="34">
</met>
</met>`,
    },
    {
      id: "profiles",
      title: "Profiles: one setting for a house style",
      description:
        '`profile` names a bundle of formatting settings: `meteo` (default), `surname-ampersand` (surname-first authors joined with `&`; `apa` is its former name) or `compact` (DOIs as a short link). The second entry has its own profile; the third keeps it but sets `author-conjunction="and"`, which beats the profile. Hover a citation: its preview shows the entry exactly as it is listed.',
      markup: `Radar networks <met cite ref="prof-chen">, calibration <met cite ref="prof-frech">, ice <met cite ref="prof-kneifel">.

<met bibliography label="References" profile="meteo" variant="plain">
<met reference id="prof-chen" authors="Chen, J.-Y.; Trömel, S." year="2020" publication-title="Radar networks for precipitation estimation" container-title="J. Hydrometeor." volume="21" pages="1–10" doi="10.1175/JHM-D-19-0001.1">
</met>
<met reference id="prof-frech" profile="surname-ampersand" authors="Frech, M.; Hagen, M.; Mammen, T." year="2017" publication-title="Monitoring the absolute calibration of a polarimetric weather radar" container-title="J. Atmos. Oceanic Technol." volume="34" pages="599–615" doi="10.1175/JTECH-D-16-0076.1">
</met>
<met reference id="prof-kneifel" profile="surname-ampersand" author-conjunction="and" authors="Kneifel, S.; Moisseev, D." year="2020" publication-title="Long-term statistics of riming" container-title="J. Atmos. Sci." volume="77" pages="3495–3508">
</met>
</met>`,
    },
    {
      id: "link-target",
      title: "Where links open",
      description:
        'Links in entries open in a new tab by default (`link-target="new-tab"`, with `rel="noopener noreferrer"`). `same-tab` keeps the reader on the page; a reference can set its own.',
      markup: `<met bibliography label="References" variant="plain" link-target="same-tab">
<met reference id="lt-same" authors="Grabowski, W. W." year="2014" publication-title="Extracting microphysical impacts in large-eddy simulations of shallow convection" container-title="J. Atmos. Sci." volume="71" pages="4493–4499" doi="10.1175/JAS-D-14-0231.1">
</met>
<met reference id="lt-new" link-target="new-tab" authors="Grabowski, W. W." year="2015" publication-title="Untangling microphysical impacts on deep convection" container-title="J. Atmos. Sci." volume="72" pages="2446–2464" doi="10.1175/JAS-D-14-0307.1">
</met>
</met>`,
    },
    {
      id: "type-hint",
      title: "A type hint for text that does not say",
      description:
        "`type-hint` names the likely type of entries whose text does not settle it, here a list of datasets. It never overrides what the text shows, and an explicit `type` always wins.",
      markup: `<met bibliography label="Data" extract="auto" variant="plain" type-hint="dataset" exports="bibtex ris csl" actions="always">
<met reference id="th-mask">
Doe, J., and A. Roe, 2022: Cloud mask from the JOYCE radar suite. Zenodo, https://doi.org/10.5281/zenodo.1234567.
</met>
</met>`,
    },
    {
      id: "events-theses-datasets",
      title: "Conference contributions, theses and datasets",
      description:
        "A contribution keeps its event, its date and how it was given; a thesis its degree and university; a dataset its version and processing level. Each is exported in the fields the formats define: `eventdate` and `school` in BibTeX, `event-date` in CSL, notes in RIS. Open the copy actions to see them.",
      markup: `<met bibliography label="Contributions, theses and data" extract="auto" variant="plain" exports="bibtex ris csl" actions="always">
<met reference id="ev-muhlbauer">
Mühlbauer, K., 2026: Xradar in Practice: Making Interoperable, Standards-Based Radar Data Exchange Work in an Open-Source Ecosystem. 13th European Conference on Radar in Meteorology and Hydrology (ERAD 2026), 24 – 28 August 2026, Belgrade, Serbia, oral presentation.
</met>
<met reference id="th-kocher">
Köcher, G., 2023: Convective cloud microphysical parameterizations in a numerical weather prediction model: an evaluation with polarimetric radar observations. Dissertation, Ludwig-Maximilians-University of Munich, Faculty of Physics, https://doi.org/10.5282/edoc.32170.
</met>
<met reference id="ds-visss" version="1.2" processing-level="L1">
Maahn, M., V. Ettrichrätz, and I. Steinke, 2024: VISSS raw data from SAIL at Gothic [Data set]. Zenodo. https://doi.org/10.5281/zenodo.1234567
</met>
</met>`,
    },
    {
      id: "related-resources",
      title: "Data and code behind a work",
      description:
        "`related-url`, `related-role` (`data`, `code`, `supplement`, ...) and `related-label` name what a work rests on; `related-2-*` and `related-3-*` add more. Links the text names are read too. One address with one role is one resource (the attribute's label wins); one address with two roles from the same source is kept twice; the same address given two different roles by the text and the attributes is reported. Authored resources are always exported and given to search engines; resources read from the text only when the entry is generated.",
      markup: `<met bibliography label="References" extract="auto" variant="plain" exports="bibtex ris csl" actions="always">
<met reference id="rel-steinheuer" related-url="https://doi.org/10.5281/zenodo.7654321" related-role="data" related-label="Radar composites" related-2-url="https://github.com/example/qvp" related-2-role="code" related-2-label="QVP code">
Steinheuer, J., S. Trömel, and U. Blahak, 2025: Utilizing polarimetric radar observations to improve the ICON-D2 two-moment microphysics. Q. J. R. Meteorol. Soc., 151, 1–20, https://doi.org/10.1002/qj.9999.
</met>
</met>`,
    },
    {
      id: "author-short",
      title: "Citation labels from the author list",
      description:
        'Without `author-short`, labels are derived from `authors`: one author by surname, two joined with "and", three or more as "et al.". `author-short` replaces the derived label.',
      markup: `One <met cite ref="label-1">, two <met cite ref="label-2">, three <met cite ref="label-3">, custom <met cite ref="label-4">.

<met bibliography label="References" variant="plain">
<met reference id="label-1" authors="Grabowski, W. W." year="2014" publication-title="Shallow convection">
</met>
<met reference id="label-2" authors="Grabowski, W. W.; Morrison, H." year="2016" publication-title="Deep convection">
</met>
<met reference id="label-3" authors="Frech, M.; Hagen, M.; Mammen, T." year="2017" publication-title="Radar calibration">
</met>
<met reference id="label-4" authors="Frech, M.; Hubbert, J." author-short="DWD" year="2020" publication-title="Network calibration">
</met>
</met>`,
    },
  ],
  "case-studies": [
    {
      id: "corsipp-riming-and-secondary-ice-production",
      title: "CORSIPP — riming and secondary ice production in complex terrain",
      markup: `<met figure
    src="https://www2.meteo.uni-bonn.de/spp2115/lib/exe/fetch.php?media=projects:corsipp_prom_1_abstract.png"
    width="700"
    title="Figure 1"
    caption="Google Earth view of the main SAIL experiment site in the Rocky Mountains. Location of W-band LIMRAD94 and the ARM-AMF2 site with the KAZR as well as the VISSS are shown."
    caption-align="left"
    click-action="lightbox"
    load-animation="zoom-in"
    zoom-pan>`,
    },
    {
      id: "corsipp-riming-and-secondary-ice-production-2",
      title:
        "CORSIPP — riming and secondary ice production in complex terrain (2)",
      markup: `<met figure
    src="https://www2.meteo.uni-bonn.de/spp2115/lib/exe/fetch.php?media=projects:corsipp_2025_1.png"
    width="800"
    title="Figure 1"
    caption="<span style='text-decoration:underline; font-style:italic;'>Panel (a)</span>: Median LIMRAD94 $K_{DP}$ between 30 and 400 m AGL (red dashed line) with the 25–75th percentile (red shading). <br><br><span style='text-decoration:underline; font-style:italic;'>Panel (b)</span>: Median LIMRAD94 $Z_e$ between 30 and 400 m AGL (green dashed line) with the 25–75th percentile (green shading). Only particles with diameter $\\geq 2.5\\,\\mathrm{mm}$ were used for the simulated ratio lines."
    caption-align="left"
    modifiers="outline"
    background="white"
    click-action="lightbox"
    load-animation="zoom-in"
    zoom-pan>`,
    },
    {
      id: "operation-hydrometeors-polarimetric-forward-operator",
      title:
        "Operation Hydrometeors — polarimetric radar forward operators for ICON",
      markup: `<met figure
    src="https://www2.meteo.uni-bonn.de/spp2115/lib/exe/fetch.php?media=projects:operation_hydrometeors_2024_unibonn_1.png"
    width="900"
    title="Figure 1"
    caption="QVPs (from 12° PPIs) of observed (top) and synthetic (middle: phase 1 model, bottom: phase 2 model) moments: $Z_\\mathrm{H}$ (left), $Z_\\mathrm{DR}$ (left center), $K_\\mathrm{DP}$ (right center), and $\\rho_\\mathrm{hv}$ (right). The data are from July 25, 2017 at the C-band station Prötzel (near Berlin). Contour lines indicate $Z_\\mathrm{H}$ and temperature."
    caption-align="left"
    background="white"
    click-action="lightbox"
    load-animation="zoom-in"
    zoom-pan>`,
    },
    {
      id: "icepolcka-convective-initiation-c-and-ka-band",
      title: "IcePolCKa — convective initiation with C- and Ka-band radar",
      markup: `<met figure-grid
    images='[
        {"src":"samples/radar-1.svg", "alt":"Convective cores"},
        {"src":"samples/radar-2.svg", "alt":"Stratiform precipitation"}
        ]'
    columns="2"
    caption="Left: Differential reflectivity histogram of precipitation of the convective cores. Right: Differential reflectivity histogram of precipitation of the surrounding stratiform precipitation region."
    load-animation="zoom-in"
    click-action="lightbox"
    zoom-pan>`,
    },
    {
      id: "icepolcka-nested-figures",
      title: "IcePolCKa — the same grid as nested figures",
      markup: `<met figure-grid columns="2" load-animation="zoom-in">
<met figure src="samples/radar-1.svg" alt="Convective cores" title="Convective cores">

<met figure src="samples/radar-2.svg" alt="Stratiform precipitation" title="Stratiform precipitation">

</met>`,
    },
    {
      id: "research-stay-at-mainz-ice-crystal-growth",
      title: "Research stay at Mainz — ice crystal growth-regime transitions",
      markup: `<met figure-grid
    images='[
        {"src":"https://www2.meteo.uni-bonn.de/spp2115/lib/exe/fetch.php?media=excursions:exc_mainz_vonterzi_kneifel_4.png","alt":"Dendritic structures at −15 °C","title":"−15 °C"},
        {"src":"https://www2.meteo.uni-bonn.de/spp2115/lib/exe/fetch.php?media=excursions:exc_mainz_vonterzi_kneifel_5.png","alt":"Dendritic structures after 20 minutes at −7 °C","title":"−7 °C (+20 min)"}
        ]'
    layout="row"
    title="Figure 3"
    caption="Dendritic structures growing. First panel: dendritic structures at −15 °C. Second panel: dendritic structures after 20 minutes of growth time at −7 °C — columnar growth has begun filling the space between the dendrite's branches."
    modifiers="card"
    click-action="lightbox"
    zoom-pan
    load-animation="fade-up">`,
    },
    {
      id: "research-stay-at-epfl-sldr-mode-polarimetry",
      title: "Research stay at EPFL — SLDR-mode radar polarimetry",
      markup: `<met figure-grid
    images='[
        {"src":"https://www2.meteo.uni-bonn.de/spp2115/lib/exe/fetch.php?media=excursions:research_stay__audrey__1a.png","alt":"Spectrogram of SNR","caption":"<strong>Figure 1a</strong>: Spectrogram of SNR"},
        {"src":"https://www2.meteo.uni-bonn.de/spp2115/lib/exe/fetch.php?media=excursions:research_stay__audrey__1b.png","alt":"Spectrogram of SLDR","caption":"<strong>Figure 1b</strong>: Spectrogram of SLDR"}
        ]'
    columns="2"
    title="Figure 1"
    caption="Spectrogram of (a) SNR and (b) SLDR at zenith pointing from radar measurements recorded on 28 January 2021 at 10:30 UTC during the ICEGENESIS campaign. Below the melting layer (≈300–400 m), low SLDR (≈−25 dB) is consistent with near-spherical liquid droplets."
    source="ICEGENESIS campaign, La Chaux-de-Fonds"
    modifiers="outline"
    click-action="lightbox"
    zoom-pan
    load-animation="zoom-in">`,
    },
  ],
};
