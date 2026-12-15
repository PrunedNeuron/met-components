import type { ReferenceProps } from "../components/reference/Reference";
import { defineComponentContract } from "./componentContract";
import { schemaProps } from "./structuredData.shared";

const metadata = (
  attribute: string,
  description: string,
  security: "plain-text" | "navigation-url" = "plain-text",
) => ({
  attribute,
  kind: "string" as const,
  configurableDefault: false,
  inheritable: false,
  security,
  description,
});

export const referenceContract = defineComponentContract<ReferenceProps>()({
  name: "reference",
  tag: "met-reference",
  dokuwiki: { content: "flow", paragraph: "stack" },
  props: {
    ...schemaProps("the reference, as a cited work"),
    id: metadata(
      "id",
      "Stable native HTML id used as the citation navigation target.",
    ),
    contentSource: {
      attribute: "content-source",
      kind: "enum",
      values: ["auto", "manual", "generated", "enhanced"],
      configurableDefault: false,
      // Bibliography inheritance uses bibliographySettings, not the generic configurable-default mechanism.
      inheritable: false,
      security: "none",
      description:
        'Which rendering of an authored reference is shown. `generated` (default): a formatted entry built from the resolved fields when the authored text was read and can be rebuilt faithfully (or, with extraction off, when the explicit attributes complete the entry type); text that only restates a field (matched to that field, never by shared words) is stated once, and a short note no field holds is kept as written. Text it cannot place, a variant of a field, or a missing or ambiguous field keeps the authored text, shown `enhanced`: nothing the author wrote is dropped. `auto`: the same as `generated` (kept for compatibility). `enhanced`: always the authored wording, order and markup, with recognised fields formatted (the journal in `container-style`, a bare `doi:` linked). `manual`: the authored text exactly as written. Metadata is read from the text in every case (unless `extract="off"`), for citations, previews and exports. With no body, every source shows the metadata entry.',
    },
    profile: {
      attribute: "profile",
      kind: "enum",
      values: ["meteo", "surname-ampersand", "apa", "compact"],
      configurableDefault: false,
      inheritable: false,
      security: "none",
      description:
        "A named bundle of formatting settings for this reference: `meteo`, `surname-ampersand` (surname-first authors joined with &; `apa` is accepted as a former name and sets only these author-list conventions, not full APA style) or `compact` (DOIs as a short link). The reference's own settings win over its profile, which wins over the bibliography's settings.",
    },
    authorStyle: {
      attribute: "author-style",
      kind: "enum",
      values: ["meteo", "surname-first", "initials-first", "full-name"],
      configurableDefault: false,
      inheritable: false,
      security: "none",
      description:
        "Override the bibliography's author order for metadata-generated entries.",
    },
    authorConjunction: {
      attribute: "author-conjunction",
      kind: "enum",
      values: ["and", "ampersand", "none"],
      configurableDefault: false,
      inheritable: false,
      security: "none",
      description:
        "Override the bibliography's word before the last author of the generated entry: `and`, `ampersand` (`&`) or `none` (plain comma list).",
    },
    containerStyle: {
      attribute: "container-style",
      kind: "enum",
      values: ["italic", "plain", "bold"],
      configurableDefault: false,
      inheritable: false,
      security: "none",
      description:
        "Override the bibliography's emphasis of the journal/container in a generated entry: `italic` (default), `plain` or `bold`.",
    },
    titleStyle: {
      attribute: "title-style",
      kind: "enum",
      values: ["plain", "italic", "quoted"],
      configurableDefault: false,
      inheritable: false,
      security: "none",
      description:
        "Override the bibliography's emphasis of the title in a generated entry: `plain` (default), `italic` or `quoted`.",
    },
    doiStyle: {
      attribute: "doi-style",
      kind: "enum",
      values: ["url", "doi", "label", "identifier", "link", "none"],
      configurableDefault: false,
      inheritable: false,
      security: "none",
      description:
        "Override the bibliography's DOI form in a generated entry: `url` (default) writes https://doi.org/10.x/y, the form Crossref and DataCite recommend and AMS, Copernicus and APA print; `doi` writes doi:10.x/y; `label` writes DOI: 10.x/y; `identifier` writes 10.x/y; `link` writes just the word DOI; `none` leaves it out. Every form links to https://doi.org.",
    },
    linkTarget: {
      attribute: "link-target",
      kind: "enum",
      values: ["new-tab", "same-tab"],
      configurableDefault: false,
      inheritable: false,
      security: "none",
      description:
        "Override the bibliography's choice of where this entry's rendered links (generated and enhanced entries, the DOI action) open: `new-tab` (default) or `same-tab`. Links written in a manual body are left as authored.",
    },
    extract: {
      attribute: "extract",
      kind: "enum",
      values: ["off", "auto", "strict"],
      configurableDefault: false,
      inheritable: false,
      security: "none",
      description:
        "Override the bibliography's metadata extraction from this entry's authored text. Extracted fields only fill gaps in the explicit attributes (which always win); see `content-source` for when the entry is shown formatted.",
    },
    typeHint: {
      attribute: "type-hint",
      kind: "enum",
      values: [
        "article",
        "inproceedings",
        "incollection",
        "book",
        "techreport",
        "phdthesis",
        "thesis",
        "dataset",
        "software",
        "preprint",
        "misc",
      ],
      configurableDefault: false,
      inheritable: false,
      security: "none",
      description:
        "Override the bibliography's `type-hint` for this entry: the work type used only when its text gives no evidence of one.",
    },
    authorShort: metadata(
      "author-short",
      "Short author label used for generated inline citations.",
    ),
    year: metadata("year", "Publication year."),
    yearSuffix: metadata(
      "year-suffix",
      "Disambiguating publication-year suffix, such as a or b.",
    ),
    authors: metadata(
      "authors",
      "Full semicolon-separated author list for previews and BibTeX.",
    ),
    publicationTitle: metadata(
      "publication-title",
      "Publication title. Named `publication-title` (not `title`) to avoid colliding with the native HTML `title` attribute's browser tooltip behavior.",
    ),
    containerTitle: metadata(
      "container-title",
      "Journal, proceedings, book, or repository title.",
    ),
    volume: metadata("volume", "Publication volume."),
    issue: metadata("issue", "Publication issue or number."),
    pages: metadata("pages", "Page range or article number."),
    number: metadata(
      "number",
      "Report, thesis or series number (`Tech. Rep. 123`).",
    ),
    status: metadata(
      "status",
      "Publication status in place of or beside a year: `in press`, `submitted`, `accepted`, `in preparation`, `forthcoming`.",
    ),
    doi: metadata(
      "doi",
      "Digital Object Identifier, with or without a doi.org prefix.",
    ),
    url: metadata("url", "Canonical publication URL.", "navigation-url"),
    type: metadata(
      "type",
      "Entry type, such as article, inproceedings, dataset or software: the BibTeX/CSL type for exports and the label at the top of the citation preview. Any other value (preprint, poster, ...) is shown as written.",
    ),
    bibtexKey: metadata("bibtex-key", "Explicit BibTeX citation key."),
    publisher: metadata(
      "publisher",
      "Publisher or institution that published the work.",
    ),
    genre: metadata(
      "genre",
      "Kind of work within its type, written as it should appear (`Dissertation`, `PhD thesis`, `Technical report`).",
    ),
    version: metadata(
      "version",
      "Release of a dataset or software (`1.2` reads `Version 1.2`; `v3.0` is shown as written).",
    ),
    processingLevel: metadata(
      "processing-level",
      "How far a dataset has been processed, as written (`Level 2`, `L1B`).",
    ),
    relatedUrl: metadata(
      "related-url",
      "Address of a related resource shown after the identifiers (`Data: https://...`).",
    ),
    relatedRole: metadata(
      "related-role",
      "What the related address holds: `data`, `code`, `supplement`, `preprint`, `slides`, `poster` or `video` (anything else reads `related`).",
    ),
    relatedLabel: metadata(
      "related-label",
      "How the related address is introduced, as written (defaults to its role: `Data`).",
    ),
    related2Url: metadata(
      "related-2-url",
      "Address of a related resource (second) shown after the identifiers (`Data: https://...`).",
    ),
    related2Role: metadata(
      "related-2-role",
      "What the related address (second) holds: `data`, `code`, `supplement`, `preprint`, `slides`, `poster` or `video` (anything else reads `related`).",
    ),
    related2Label: metadata(
      "related-2-label",
      "How the related address (second) is introduced, as written (defaults to its role: `Data`).",
    ),
    related3Url: metadata(
      "related-3-url",
      "Address of a related resource (third) shown after the identifiers (`Data: https://...`).",
    ),
    related3Role: metadata(
      "related-3-role",
      "What the related address (third) holds: `data`, `code`, `supplement`, `preprint`, `slides`, `poster` or `video` (anything else reads `related`).",
    ),
    related3Label: metadata(
      "related-3-label",
      "How the related address (third) is introduced, as written (defaults to its role: `Data`).",
    ),
    eventDate: metadata(
      "event-date",
      "When the event the work was given at took place, as written (`4–9 September 2022`).",
    ),
    eventPlace: metadata(
      "event-place",
      "Where that event took place (`Bonn, Germany`, `online`).",
    ),
    presentation: metadata(
      "presentation",
      "How the work was given there (`oral presentation`, `poster`).",
    ),
    editor: metadata(
      "editor",
      "Editors, semicolon-separated like `authors` (`Surname, Initials`).",
    ),
    isbn: metadata("isbn", "ISBN of a book or chapter."),
    issn: metadata("issn", "ISSN of the journal or series."),
    abstract: metadata(
      "abstract",
      "The work's abstract, for structured data and Google Scholar.",
    ),
    language: metadata(
      "language",
      "Language of the work as a BCP 47 tag (`en`, `de`).",
    ),
    date: metadata(
      "date",
      "Full publication date (`YYYY-MM-DD`, `YYYY-MM`) when more than the year is known.",
    ),
    arxiv: metadata("arxiv", "arXiv identifier (`2301.01234`)."),
    pmid: metadata("pmid", "PubMed identifier."),
    license: metadata(
      "license",
      "Licence of the work: a URL or a name such as `CC BY 4.0`.",
    ),
    keywords: metadata("keywords", "Comma-separated keywords."),
  },
  slots: [
    {
      name: "",
      description:
        "Authoritative manually authored DokuWiki bibliography content.",
    },
  ],
  cssParts: [
    { name: "entry", description: "The semantic bibliography entry row." },
    { name: "number", description: "The optional quiet ordinal number." },
    {
      name: "content",
      description: "The authored or metadata-generated bibliography text.",
    },
    {
      name: "actions",
      description: "The DOI, copy, BibTeX, and citation-backlink actions.",
    },
  ],
  cssProperties: [
    {
      name: "--met-reference-accent",
      description: "Action, focus, and target-highlight accent.",
      default: "var(--met-color-accent)",
    },
    {
      name: "--met-reference-muted",
      description: "Numbering and secondary action color.",
      default: "var(--met-color-text-muted)",
    },
    {
      name: "--met-reference-border",
      description: "Reference action border color.",
    },
    {
      name: "--met-reference-hover",
      description: "Subtle reference-row hover surface.",
    },
    {
      name: "--met-reference-highlight",
      description: "Temporary target-highlight surface.",
    },
  ],
});
