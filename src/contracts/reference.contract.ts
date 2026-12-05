import type { ReferenceProps } from "../components/reference/Reference";
import { defineComponentContract } from "./componentContract";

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
    id: metadata(
      "id",
      "Stable native HTML id used as the citation navigation target.",
    ),
    contentSource: {
      attribute: "content-source",
      kind: "enum",
      values: ["auto", "manual", "generated"],
      configurableDefault: false,
      // Bibliography inheritance uses bibliographySettings, not the generic configurable-default mechanism.
      inheritable: false,
      security: "none",
      description:
        "Override the bibliography's displayed-content source: `auto`/`manual` prefer authored text; `generated` prefers metadata, with fallback when unavailable.",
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
    doi: metadata(
      "doi",
      "Digital Object Identifier, with or without a doi.org prefix.",
    ),
    url: metadata("url", "Canonical publication URL.", "navigation-url"),
    type: metadata(
      "type",
      "Best-effort BibTeX entry type, such as article or inproceedings.",
    ),
    bibtexKey: metadata("bibtex-key", "Explicit BibTeX citation key."),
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
