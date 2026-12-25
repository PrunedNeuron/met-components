/**
 * Targeted DokuWiki inputs for the differential fixtures (see
 * tests/fixtures/docs/README.md) - edge cases of the met-components
 * grammar and of the DokuWiki text subset the browser compiler ports.
 * Every builder preset and documentation example is ALSO exported as a
 * fixture input automatically (scripts/export-docs-fixture-inputs.mjs);
 * this list covers what examples alone would not.
 *
 * `expect: "unsupported"` marks inputs the browser port deliberately does
 * not reproduce: the test then asserts it is REPORTED as DokuWiki-only
 * instead of compared.
 */
export type FixtureCase = {
  id: string;
  markup: string;
  expect?: "supported" | "unsupported" | "parse-error";
};

/** Two reports: prose and references, alternating in the second tab. */
const REPORT_TABS = `<met tabs>
<met tab id="r26" label="Final report 2026">
Snow riming <met cite ref="koetsche-2025"> and <met cite ref="kotsche-2025" mode="narrative">.

=== Methods ===
Drops <met cite ref="von-terzi-2022 frech-seltmann-2017" prenote="see" postnote="p. 3">.

<met figure src="a.png" caption="After <met cite ref='frech-2017'>.">

<met bibliography>
  * Kötsche, A., and M. Maahn, 2025: Snow microphysics, Atmos. Chem. Phys., 25, 1-20
  * Frech, M., and J. Seltmann, 2017: Radar calibration, Atmos. Meas. Tech., 10, 583-599
  * von Terzi, L., J. Dias Neto, and D. Ori, 2022: Ice growth, Atmos. Chem. Phys., 22, 11795-11821
</met>
</met>
<met tab id="r23" label="Status 2023">
First part <met cite ref="frech-2017">.

<met bibliography>
  * Frech, M., 2017: Another study, Meteorol. Z., 26, 1-9
</met>

== Second part ==
More, still <met cite ref="unknown-1999">.

<met bibliography label="More references">
  * Frech, M., 2017: A third study, Meteorol. Z., 26, 10-19
  * Frech, M., and A. Weber, 2017: A fourth study, Meteorol. Z., 26, 20-29
</met>
Closing <met cite ref="frech-2017"> and <met cite ref="frech-weber-2017" collapse="none">.
</met>
</met>`;

export const FIXTURE_CASES: FixtureCase[] = [
  // --- project presets (inc/project.php) and citation keys (inc/citation.php) ---
  {
    id: "project-report-repeated-ids",
    markup: `<met tabs>
<met tab id="new" label="2025">
New <met cite ref="ori-2020"> and <met cite ref="maier-2016a">.

<met bibliography>
<met reference id="ori-2020">Ori, D., 2020: One title. J. Test, 1, 1-2.</met>
  * Maier, P. Huber, and U. Wolf, 2016a: A title. //J. Test//, 1, 1-2.
</met>
</met>
<met tab id="old" label="2021">
Old <met cite ref="ori-2020"> <met cite ref="campaign-2023b">.

<met figure src="a.png" caption="After <met cite ref='ori-2020'>.">

<met bibliography>
<met reference id="ori-2020">Ori, D., 2020: One title. J. Test, 1, 1-2.</met>
<met reference id="ori-2020-2">Ori, D., 2020: Two title. J. Test, 2, 1-2.</met>
  * Campaign Second Winter (15.11.2022 - 05.06.2023), 2023b, artwork.
</met>
</met>
</met>`,
  },
  {
    id: "project-report",
    markup: `<met project preset="report">
<met project-header>
<met text as="h2">Title</met>
Project based at \\\\ **DWD** \\\\ Jane Doe (PI)
</met>
${REPORT_TABS}
</met>`,
  },
  {
    id: "project-report-plain-wiki-heading",
    markup: `<met project preset="report-plain" border="strong">
<met project-header>
===== Title =====
Project based at DWD
</met>
${REPORT_TABS}
</met>`,
  },
  {
    id: "project-report-no-tabs",
    markup:
      '<met project preset="report" justify="false">\n<met project-header>\n<met text as="h1">Title</met>\n</met>\n\nText <met cite ref="ipcc-2021">.\n\n<met bibliography variant="plain">\n<met reference id="ar6" authors="{IPCC}" year="2021" publication-title="AR6">\n</met>\n</met>\n</met>',
  },
  {
    id: "project-report-own-sections",
    markup:
      '<met project preset="report">\n<met project-header>\n<met text as="h2">Title</met>\n<met project-section label="People">\nJane Doe\n</met>\n</met>\n<met tabs variant="soft">\n<met tab id="a" label="A">\nBefore.\n\n<met project-section kind="summary">\nKey findings.\n</met>\n</met>\n<met tab id="b" label="B">\nWrapped.\n</met>\n</met>\n</met>',
  },
  {
    id: "project-figure-defaults",
    markup:
      '<met project figure-defaults=\'{"captionAlign":"justify","background":"white","src":"x.png"}\'>\n<met figure src="a.png" caption="A">\n\n<met figure src="b.png" caption="B" background="none">\n\n<met figure-grid columns="2" figure-defaults=\'{"background":"none"}\' caption="Grid">\n<met figure src="c.png" caption="C">\n<met figure src="d.png" caption="D">\n</met>\n</met>',
  },
  {
    id: "cite-key-scope-and-id",
    markup:
      '<met cite ref="frech-2017" scope="two">, <met cite ref="frech-2017">, <met cite ref="own-id">, <met cite ref="frech-2017" text="label">\n\n<met bibliography id="one">\n<met reference id="own-id" authors="Frech, M." year="2017" publication-title="One">\n</met>\n</met>\n\n<met bibliography id="two" citation-style="numeric">\n<met reference id="x2" authors="Frech, M." year="2017" publication-title="Two">\n</met>\n</met>',
  },
  // --- attributes & escaping ---
  { id: "attr-basic", markup: '<met figure src="a.png" caption="x">' },
  { id: "attr-wc-prefix", markup: "<wc figure src='a.png' caption='x'>" },
  { id: "attr-bare-boolean", markup: '<met math tex="x" display>' },
  // A block leaf component where only inline content is allowed: real PHP
  // decides whether it is a live element or literal text.
  {
    id: "leaf-in-composed-cell",
    markup:
      '<met table>\n<met table-body>\n<met table-row>\n<met table-cell>a <met figure src="a.png"> b</met>\n</met>\n</met>\n</met>',
  },
  {
    id: "leaf-in-list-item",
    markup: '  * a <met figure src="a.png"> b',
    expect: "unsupported",
  },
  {
    id: "leaf-in-wiki-cell",
    markup: '| a <met figure src="a.png"> b | c |',
    expect: "unsupported",
  },
  {
    id: "leaf-in-bold",
    markup: 'x **a <met figure src="a.png"> b** y',
    expect: "unsupported",
  },
  // isSafeUrl reads the scheme as a browser does, not as parse_url does:
  // "javascript:12" is a script URL to the browser even though parse_url
  // reads it as host:port, and leading spaces/controls or an embedded tab
  // are stripped by the browser before it reads the scheme.
  {
    id: "url-scheme-port-query",
    markup:
      '<met figure src="a.png" href="javascript:1?alert(1):0" caption="x">',
  },
  {
    id: "url-scheme-port-fragment",
    markup: '<met figure src="a.png" href="javascript:1#x" caption="x">',
  },
  {
    id: "url-scheme-host-port",
    markup: '<met figure src="a.png" href="javascript:12" caption="x">',
  },
  {
    id: "url-scheme-host-port-path",
    markup: '<met figure src="a.png" href="javascript:12/x" caption="x">',
  },
  {
    id: "url-scheme-port-overflow",
    markup: '<met figure src="a.png" href="javascript:65536" caption="x">',
  },
  {
    id: "url-scheme-six-digits",
    markup: '<met figure src="a.png" href="javascript:123456" caption="x">',
  },
  {
    id: "url-scheme-mailto-port-query",
    markup: '<met figure src="a.png" href="mailto:12?subject=x" caption="x">',
  },
  {
    id: "url-scheme-host-port-script",
    markup:
      '<met figure src="a.png" href="javascript:12/alert(1)" caption="x">',
  },
  {
    id: "url-scheme-leading-space",
    markup: '<met figure src="a.png" href=" javascript:alert(1)" caption="x">',
  },
  {
    id: "url-scheme-embedded-tab",
    markup: '<met figure src="a.png" href="java\tscript:alert(1)" caption="x">',
  },
  {
    id: "url-scheme-relative-colon",
    markup:
      '<met figure src="/_media/wiki:a.png" href="?id=wiki:page" caption="x">',
  },
  {
    id: "url-srcset-form-feed",
    markup:
      '<met figure src="a.png" srcset="a.png 1x,\fjavascript:alert(1) 2x" caption="x">',
  },
  {
    id: "url-caption-link-leading-space",
    markup:
      '<met figure src="a.png">\nA <a href=" javascript:alert(1)">bad</a> link.\n</met>',
  },
  // An explicitly empty value is not an omission: alt="" marks an image
  // as having no text alternative, which the builder must be able to write.
  { id: "attr-empty-alt", markup: '<met figure src="a.png" alt="">' },
  {
    id: "attr-explicit-false",
    markup: '<met figure src="a.png" hide-lightbox-caption="false">',
  },
  {
    id: "attr-escaping",
    markup: `<met figure src="a.png" caption="A &amp; B <br> 'quoted' <strong>x</strong>">`,
  },
  {
    id: "attr-single-quoted-with-double",
    markup: `<met figure src='a.png' caption='See <a href="https://example.com">link</a>.'>`,
  },
  {
    id: "attr-multiline",
    markup:
      '<met figure src="a.png"\n    caption="line one\nline two"\n    width="420">',
  },
  { id: "attr-uppercase-name", markup: '<met figure SRC="a.png" Caption="x">' },
  {
    id: "attr-duplicate",
    markup: '<met figure src="a.png" caption="first" caption="second">',
  },
  {
    id: "attr-onclick-dropped",
    markup: '<met figure src="a.png" onclick="alert(1)" onmouseover="x">',
  },
  {
    id: "attr-unsafe-src",
    markup: '<met figure src="javascript:alert(1)" caption="x">',
  },
  {
    id: "attr-data-src",
    markup: '<met figure src="data:image/png;base64,AAAA" caption="x">',
  },
  {
    id: "attr-unsafe-href",
    markup: '<met figure src="a.png" href="javascript:alert(1)">',
  },
  {
    id: "attr-data-href",
    markup: '<met figure src="a.png" href="data:text/html,x">',
  },
  {
    id: "attr-unsafe-srcset",
    markup: '<met figure src="a.png" srcset="a.png 1x, javascript:x 2x">',
  },
  {
    id: "attr-unknown-kept",
    markup: '<met figure src="a.png" data-note="kept" mystery="1">',
  },
  {
    id: "attr-value-alias",
    markup:
      '<met figure src="a.png" shadow="subtle">\n\n<met section shadow=" Soft "><met project-body shadow="soft">\nText.\n</met></met>\n\n<met tabs density="normal" sticky="true"><met tab id="a" label="A">\nText.\n</met></met>',
  },
  {
    id: "attr-gt-in-value",
    markup: '<met figure src="a.png" caption="a > b">',
  },
  {
    id: "images-json-sanitized",
    markup: `<met figure-grid columns="2" images='[{"src":"a.png","href":"javascript:x"},{"src":"javascript:y","title":"T"},{"src":"b.png","srcset":"b.png 1x, javascript:z 2x"}]'>`,
  },
  {
    id: "images-json-unicode",
    markup: `<met figure-grid images='[{"src":"a.png","title":"Größe/Ø"}]'>`,
  },

  // --- leaf / inline ---
  {
    id: "inline-in-paragraph",
    markup:
      'See <met math tex="x^2"> and <met cite ref="smith2020"> in <met xref target="fig1">.',
  },
  { id: "inline-alone", markup: '<met math tex="\\frac{a}{b}" display>' },
  {
    id: "block-splits-paragraph",
    markup: 'Before <met figure src="a.png"> after text\nnext line',
  },
  {
    id: "two-figures",
    markup: '<met figure src="a.png">\n\n<met figure src="b.png">',
  },
  {
    id: "unknown-component",
    markup: '<met unknown-widget foo="1">',
    expect: "parse-error",
  },

  // --- figure body caption ---
  {
    id: "figure-body-caption",
    markup:
      '<met figure src="a.png">A **plain** <strong>bold</strong> caption with <met math tex="x"> and <a href="https://example.org">a link</a>.</met>',
  },
  {
    id: "figure-body-caption-unsafe",
    markup:
      '<met figure src="a.png">Text <a href="javascript:x">bad</a> <script>x</script> <em onclick="x">em</em></met>',
  },
  { id: "figure-body-caption-empty", markup: '<met figure src="a.png"></met>' },
  {
    id: "figure-grid-body-captions",
    markup:
      '<met figure-grid columns="2">\n<met figure src="a.png">Flux $\\Phi$ and <code>$x$</code></met>\n<met figure src="b.png" caption="Attribute">\n</met>',
  },
  {
    id: "card-section-figure-last",
    markup:
      '<met card-grid>\n<met card title="C">\n<met card-section>\nText $a^2$\n<met figure src="a.png">\n</met>\n</met>\n</met>',
  },

  // --- containers ---
  {
    id: "figure-grid-composed",
    markup:
      '<met figure-grid columns="2">\n  <met figure src="a.png" title="A">\n  <met figure src="b.png" title="B">\n</met>',
  },
  {
    id: "figure-grid-nested-grid",
    markup:
      '<met figure-grid columns="1">\n  <met figure-grid columns="2">\n    <met figure src="a.png">\n    <met figure src="b.png">\n  </met>\n  <met figure src="c.png">\n</met>',
  },
  {
    id: "figure-grid-legacy-in-composed",
    markup: `<met figure-grid>\n  <met figure-grid images='[{"src":"a.png"}]'>\n  <met figure src="b.png">\n</met>`,
  },
  {
    id: "container-stray-text",
    markup:
      '<met figure-grid>\n  stray words\n  <met figure src="a.png">\n</met>',
  },
  {
    id: "container-unclosed",
    markup: '<met figure-grid>\n  <met figure src="a.png">',
    expect: "parse-error",
  },
  // A rich child without its own close claims the container's `</met>` (rich.php's `.*?</met>`).
  {
    id: "card-grid-nested",
    markup:
      '<met card-grid columns="2">\n<met card title="Alpha" image="a.png" href="https://example.org">\n<met card-section label="Period">\n2021-2023\n</met>\n<met card-section>\nA **summary** paragraph.\n</met>\n</met>\n<met card title="Beta">\n<met card-section variant="metadata" label="Lead">\nDr. Example\n</met>\n</met>\n</met>',
  },
  {
    id: "bibliography",
    markup:
      'As shown by <met cite ref="smith2020"> and <met cite ref="doe2019" mode="narrative">.\n\n<met bibliography label="References">\n<met reference id="smith2020" author-short="Smith" year="2020" authors="Smith, J." publication-title="Riming in clouds" container-title="J. Atmos. Sci." doi="10.1000/xyz">\nSmith, J. (2020). Riming in clouds.\n</met>\n<met reference id="doe2019" author-short="Doe" year="2019">\n</met>\n</met>',
  },

  // --- flow ---
  {
    id: "tabs-flow",
    markup:
      '<met tabs label="Results">\n<met tab id="a" label="Alpha">\nSome **bold** and //italic// text with \'\'code\'\' and [[https://example.org|a link]].\n\nSecond paragraph with <met math tex="e_s">.\n\n  * item one\n  * item two\n    * nested\n  - ordered?\n</met>\n<met tab id="b" label="Beta" disabled>\n=== Heading ===\nMore text\n</met>\n</met>',
  },
  {
    id: "tab-figure-steals-close",
    markup:
      '<met tabs>\n<met tab id="x" label="X">\n<met figure src="b.png">\n</met>\n<met tab id="y" label="Y">\nPara\n</met>\n</met>',
  },
  {
    id: "tab-figure-blank-line",
    markup:
      '<met tabs>\n<met tab id="x" label="X">\n<met figure src="b.png">\n\n</met>\n<met tab id="y" label="Y">\nPara\n</met>\n</met>',
  },
  {
    id: "tab-invalid-outside-tabs",
    markup:
      '<met figure-grid>\n<met tab id="x" label="X">\nhidden text <met figure src="a.png">\n\n</met>\n</met>',
  },
  {
    id: "text-flow",
    markup:
      '<met text align="center" wrap="balance">\nCentered **text** with a line\\\\ break.\n</met>',
  },
  {
    id: "project-flow",
    markup:
      '<met project layout="article" width="reading">\n===== Overview =====\nIntro paragraph.\n\n==== Details ====\nMore.\n</met>',
  },
  {
    id: "headings-sections",
    markup:
      "===== First =====\nText one.\n\n==== Sub ====\nText two.\n\n===== First =====\nDuplicate title.\n\n====== Deep ======\nLevel 1? no.",
  },
  {
    id: "headings-in-flow",
    markup: "<met text>\n===== Inside =====\nBody\n</met>\n\nAfter",
  },

  // --- typography subset ---
  {
    id: "typography",
    markup:
      'He said "hello" -- then (c) 640x480 HTML and CSS... => done <- back. A "x" and "y".',
  },
  { id: "typography-quotes-format", markup: 'A "**bold**" quote and "plain".' },
  {
    id: "formatting-nested",
    markup:
      "**bold //bold-italic// bold** __under__ <sub>2</sub> <sup>3</sup> <del>gone</del>",
  },
  { id: "linebreaks", markup: "one\\\\ two\\\\\nthree" },
  {
    id: "external-links",
    markup:
      "[[https://example.org]] and [[https://example.org/a?b=1&c=2|Label & more]] and [[ftp://files.example.org|files]].",
  },
  {
    id: "acronym-boundaries",
    markup: "HTML5 vs HTML, xHTML and (HTML) and HTML.",
  },
  { id: "smiley", markup: "Nice :-) FIXME", expect: "unsupported" },
  { id: "bare-url", markup: "Visit https://example.org now" },
  {
    id: "bare-url-trailing-punctuation",
    markup:
      "See https://example.org/a-b?c=1&d=2. Or (https://example.org/x), or https://example.org/y;",
  },
  {
    id: "bare-url-reference-extracted",
    markup:
      '<met bibliography extract="auto">\n<met reference id="b">\nShrestha, P., S. Trömel, R. Evaristo and C. Simmer, 2022b: Evaluation of modelled summertime convective storms using polarimetric radar observations, Atmos. Chem. Phys., 22, 7593–7618, https://doi.org/10.5194/acp-22-7593-2022.\n</met>\n</met>',
  },
  {
    id: "internal-link",
    markup: "See [[wiki:syntax|syntax]].",
    expect: "unsupported",
  },
  { id: "media", markup: "{{wiki:dokuwiki-128.png}}", expect: "unsupported" },
  {
    id: "unclosed-bold",
    markup: "Unclosed **bold here",
    expect: "unsupported",
  },
  {
    id: "preformatted",
    markup: "  indented code\n  block",
    expect: "unsupported",
  },

  // --- lists & legacy tables ---
  {
    id: "lists",
    markup:
      '  * one\n  * two **bold**\n    * nested <met math tex="y">\n  * three\n\n  - first\n  - second',
  },
  {
    id: "wiki-table",
    markup:
      "^ H1 ^ H2 ^ H3 ^\n| a | b | c |\n|  right|left  |  center  |\n| span || x |\n| y | ::: | z |",
  },
  {
    id: "wiki-table-row-header",
    markup: "^ Label | a | b |\n^ Other | c | d |",
  },
  {
    id: "wiki-table-inline",
    markup:
      '^ Quantity ^ Value ^\n| $K_{DP}$ | <met math tex="2^\\circ"> per km |\n| **bold** | [[https://example.org|link]] |',
  },
  {
    id: "met-table-legacy",
    markup:
      '<met table variant="academic" caption="Legacy table">\n^ A ^ B ^\n| 1 | 2 |\n</met>',
  },

  // --- composed table ---
  {
    id: "table-composed",
    markup:
      '<met table caption="Composed" striped>\n<met table-head>\n<met table-row>\n<met table-cell header scope="col">Name</met>\n<met table-cell header scope="col" align="right">Value</met>\n</met>\n</met>\n<met table-body>\n<met table-row>\n<met table-cell header scope="row">Alpha</met>\n<met table-cell align="right" colspan="1">1.0 "x" -- y</met>\n</met>\n<met table-row>\n<met table-cell header scope="row" rowspan="2">Beta</met>\n<met table-cell nowrap background="#eef" text-color="rgb(0, 0, 0)" width="8rem" valign="top">**2.0** <met math tex="x"></met>\n</met>\n</met>\n</met>\n<met table-foot>\n<met table-row>\n<met table-cell colspan="2">Footer</met>\n</met>\n</met>\n</met>',
  },
  {
    id: "table-cell-invalid-attrs",
    markup:
      '<met table>\n<met table-body>\n<met table-row>\n<met table-cell colspan="0" rowspan="x" scope="col" align="middle" valign="center" width="wide" background="url(x)" text-color="red;" foo="1" onclick="x">x</met>\n</met>\n</met>\n</met>',
  },
  {
    id: "table-missing-body",
    markup:
      "<met table>\n<met table-head>\n<met table-row>\n<met table-cell header>H</met>\n</met>\n</met>\n</met>",
  },
  {
    id: "table-part-outside",
    markup: "<met table-row>\n<met table-cell>x</met>\n</met>",
  },
  {
    id: "table-stray-text",
    markup:
      "<met table>\nstray\n<met table-body>\n<met table-row>\n<met table-cell>x</met>\n</met>\n</met>\n</met>",
  },
  {
    id: "fallback-text-card",
    markup:
      '<met card-grid>\n<met card title="Project <A> & B" subtitle="2021 - 2024" href="https://example.org/p?a=1&b=2" heading-level="2" image="i.png" alt="Radar">\n<met card-section variant="metadata" label="Host <institute>">\nBonn\n</met>\n</met>\n<met card subtitle="Sub" href="/p">\n</met>\n<met card image="i.png" alt="Alt" href="/q">\n</met>\n<met card image="i.png" decorative href="/r">\n</met>\n<met card title="X" href="javascript:alert(1)" heading-level="9">\n</met>\n</met>',
  },
  {
    id: "fallback-text-figure",
    markup:
      '<met figure src="a.png" title="Figure 1" caption="Radar <b>loop</b>" href="/radar"> <met figure src="b.png" alt="Only alt" href="/b"> <met figure src="c.png" title="T" caption-style="badge" caption="C"> <met figure src="d.png" title="Fig" href="/d">Body caption.</met> <met figure src="e.png" title="E" href="/e" lightbox> <met figure src="f.png" title="F" href="/f" click-action="lightbox"> <met figure src="g.png" title="G" href="/g" lightbox="false">',
  },
  {
    id: "table-in-figure-grid",
    markup:
      "<met figure-grid>\n<met table>\n<met table-body>\n<met table-row>\n<met table-cell>x</met>\n</met>\n</met>\n</met>\n</met>",
  },
  // --- bibliography list ingestion (component.php ingestBibliographyLists()) ---
  {
    id: "bibliography-list-ingestion",
    markup:
      '<met bibliography>\n<met reference id="a">\nDoe, J., 2020: A title. //J. Atmos. Sci.//, 77, 1-2.\n</met>\n  * Roe, J., 2021: B title. //Mon. Wea. Rev.//, 7, 1-2, [[https://doi.org/10.1175/x]].\n  * Parent\n    * child\n  * Roe, J., 2021: B title. //Mon. Wea. Rev.//, 7, 1-2, [[https://doi.org/10.1175/x]].\n</met>',
  },
  {
    // Anonymous anchors skip ids already held by any component or heading,
    // and repeats count up linearly.
    id: "bibliography-list-ingestion-collisions",
    markup:
      '===== ref-274e1ae9 =====\n<met figure id="ref-274e1ae9-2">\n</met>\n<met bibliography>\n  * Roe, J., 2021: B title. //Mon. Wea. Rev.//, 7, 1-2, [[https://doi.org/10.1175/x]].\n  * Roe, J., 2021: B title. //Mon. Wea. Rev.//, 7, 1-2, [[https://doi.org/10.1175/x]].\n  * Roe, J., 2021: B title. //Mon. Wea. Rev.//, 7, 1-2, [[https://doi.org/10.1175/x]].\n</met>',
  },
  {
    id: "bibliography-list-ingest-off",
    markup:
      '<met bibliography ingest="off">\n  * Roe, J., 2021: B title.\n</met>',
  },
  {
    // A mixed ordered list keeps its numbering: it stays as authored.
    id: "bibliography-ordered-list-mixed",
    markup:
      "<met bibliography>\n  - Roe, J., 2021: B title. //Mon. Wea. Rev.//, 7, 1-2.\n  - Parent\n    - child\n  - Poe, J., 2022: C title. //Mon. Wea. Rev.//, 8, 1-2.\n</met>",
  },
  {
    id: "bibliography-ordered-list",
    markup:
      "<met bibliography>\n  - Smith, A., 2019: Rain. //Q. J. R. Meteorol. Soc.//, 145, 10-20.\n  - Smith, A., 2019: Rain. //Q. J. R. Meteorol. Soc.//, 145, 10-20.\n</met>",
  },
];
