/**
 * The schema.org entity metadata shared by `<met project>` (a project page's
 * main entity) and `<met seo>` (any page's main entity, e.g. a programme
 * homepage). One definition, so the two directives can never drift apart -
 * the DokuWiki plugin reads both from the generated manifest
 * (component.php recordStructuredData()).
 *
 * None of these props is displayed: they feed the page's JSON-LD graph and
 * its Open Graph / Twitter card.
 */

import { enumProp } from "./layout.shared";

export type EntityMetadataProps = {
  /** Canonical entity name for search engines (`name`). */
  name?: string;
  /** Parent research programme (`parentOrganization`). */
  program?: string;
  /** Funding organization (`funder`). */
  funder?: string;
  /** Host institution (a `member` organization). */
  institution?: string;
  /** Start date (`YYYY`, `YYYY-MM` or `YYYY-MM-DD`). */
  startDate?: string;
  /** End date (`YYYY`, `YYYY-MM` or `YYYY-MM-DD`). */
  endDate?: string;
  /** Comma-separated topics (`keywords`). */
  keywords?: string;
  /** Comma-separated absolute links to the entity's records elsewhere (`sameAs`). */
  sameAs?: string;
  /** Grant or programme number (`identifier`). */
  identifier?: string;
  /** Representative image (`image`); never used as the logo. */
  image?: string;
  /** Organization logo (`logo`). */
  logo?: string;
  /** Open Graph / Twitter preview image. */
  socialImage?: string;
  /** Alternative text of the preview image (`og:image:alt`). */
  socialImageAlt?: string;
  /** The schema.org type of the page's main entity. */
  entity?: EntityType;
  /** The schema.org type of the page itself. */
  pageType?: PageType;
  /** Other names people search for, comma-separated (`alternateName`). */
  alternateName?: string;
  /** The entity's description (defaults to the page's abstract). */
  description?: string;
  /** The entity's canonical URL when it is not this page. */
  url?: string;
  /** Page title override for search and sharing (`name`, `og:title`). */
  title?: string;
  /** Headline of an article-type entity (`headline`, at most 110 characters). */
  headline?: string;
  /** Abstract of a work-type entity (`abstract`). */
  abstract?: string;
  /** Official name of an organization (`legalName`). */
  legalName?: string;
  /** Tagline (`slogan`). */
  slogan?: string;
  /** Contact e-mail (`email`). */
  email?: string;
  /** Contact telephone (`telephone`). */
  telephone?: string;
  /** Postal address `street; locality; region; postal code; country`. */
  address?: string;
  /** A person's job title (`jobTitle`). */
  jobTitle?: string;
  /** ROR id of an organization. */
  ror?: string;
  /** ORCID iD of a person. */
  orcid?: string;
  /** Wikidata item (`Q123`). */
  wikidata?: string;
  /** DOI of a work-type entity. */
  doi?: string;
  /** ISBN of a book. */
  isbn?: string;
  /** Grant number of the funding (`MonetaryGrant`). */
  fundingId?: string;
  /** Sponsor organizations. */
  sponsor?: string;
  /** Authors (`author`). */
  author?: string;
  /** Creators (`creator`). */
  creator?: string;
  /** Contributors (`contributor`). */
  contributor?: string;
  /** Editors (`editor`). */
  editor?: string;
  /** Principal investigators. */
  principalInvestigator?: string;
  /** Maintainers (`maintainer`). */
  maintainer?: string;
  /** Publication date (`datePublished`). */
  datePublished?: string;
  /** Last modification date (`dateModified`). */
  dateModified?: string;
  /** Creation date (`dateCreated`). */
  dateCreated?: string;
  /** Language of the content (`inLanguage`). */
  inLanguage?: string;
  /** Licence (a URL or an SPDX / Creative Commons name). */
  license?: string;
  /** Copyright holder. */
  copyrightHolder?: string;
  /** Copyright year. */
  copyrightYear?: string;
  /** Genre (`genre`). */
  genre?: string;
  /** What the page is about, comma-separated (`about`). */
  about?: string;
  /** What the page mentions, comma-separated (`mentions`). */
  mentions?: string;
  /** Whether the content is free (`isAccessibleForFree`). */
  isAccessibleForFree?: string;
  /** CSS selectors of the speakable parts, comma-separated. */
  speakable?: string;
  /** The last breadcrumb's name. */
  breadcrumbName?: string;
  /** Robots directives (`noindex`, `max-image-preview:large`, …). */
  robots?: string;
  /** Canonical URL override. */
  canonical?: string;
  /** Title of the link preview. */
  socialTitle?: string;
  /** Description of the link preview. */
  socialDescription?: string;
  /** Open Graph type. */
  ogType?: string;
  /** Twitter card type. */
  twitterCard?: string;
  /** Twitter / X handle of the site. */
  twitterSite?: string;
  /** Twitter / X handle of the author. */
  twitterCreator?: string;
  /** Google Scholar `citation_*` tags: auto, on or off. */
  scholarTags?: "auto" | "on" | "off";
  /** Additional schema.org JSON-LD (a JSON object or list), merged into the page's graph. */
  jsonLd?: string;
  /** Additional `<meta>` tags, `name=value; name=value`. */
  extraMeta?: string;
};

export const ENTITY_TYPES = [
  "ResearchProject",
  "Organization",
  "ResearchOrganization",
  "EducationalOrganization",
  "CollegeOrUniversity",
  "Person",
  "ScholarlyArticle",
  "Article",
  "TechArticle",
  "Report",
  "Thesis",
  "Book",
  "Dataset",
  "SoftwareSourceCode",
  "CreativeWork",
] as const;
export type EntityType = (typeof ENTITY_TYPES)[number];

export const PAGE_TYPES = [
  "WebPage",
  "AboutPage",
  "CollectionPage",
  "ContactPage",
  "ProfilePage",
  "FAQPage",
  "ItemPage",
  "SearchResultsPage",
] as const;
export type PageType = (typeof PAGE_TYPES)[number];

export const plainTextProp = (description: string) =>
  ({
    kind: "string",
    configurableDefault: false,
    inheritable: false,
    security: "plain-text",
    description,
  }) as const;

export const navigationUrlProp = (description: string) =>
  ({
    kind: "string",
    configurableDefault: false,
    inheritable: false,
    security: "navigation-url",
    description,
  }) as const;

export const imageUrlProp = (description: string) =>
  ({
    kind: "string",
    configurableDefault: false,
    inheritable: false,
    security: "image-url",
    description,
  }) as const;

/** Contract entries for {@link EntityMetadataProps}; spread into a contract's `props`. */
export const entityMetadataProps = {
  name: {
    attribute: "name",
    ...plainTextProp(
      "The entity's name for search engines (schema.org `name`). Defaults to the page title.",
    ),
  },
  program: {
    attribute: "program",
    ...plainTextProp(
      'The research programme it belongs to (`"SPP 2115 PROM"`), for structured data (`parentOrganization`).',
    ),
  },
  funder: {
    attribute: "funder",
    ...plainTextProp(
      'The funding organization (`"Deutsche Forschungsgemeinschaft (DFG)"`), for structured data (`funder`).',
    ),
  },
  institution: {
    attribute: "institution",
    ...plainTextProp(
      'The host institution (`"University of Bonn"`), for structured data (a `member` organization).',
    ),
  },
  startDate: {
    attribute: "start-date",
    ...plainTextProp(
      "Start date - `YYYY`, `YYYY-MM` or `YYYY-MM-DD` - for structured data (`foundingDate`/`startDate`).",
    ),
  },
  endDate: {
    attribute: "end-date",
    ...plainTextProp(
      "End date - `YYYY`, `YYYY-MM` or `YYYY-MM-DD` - for structured data.",
    ),
  },
  keywords: {
    attribute: "keywords",
    ...plainTextProp(
      'Comma-separated topics (`"polarimetric radar, riming, snowfall"`), for structured data (`keywords`).',
    ),
  },
  sameAs: {
    attribute: "same-as",
    ...plainTextProp(
      "Comma-separated absolute links to the entity's own records elsewhere - the funder's project database (DFG GEPRIS), a website - for structured data (`sameAs`), so search engines merge them into one entity.",
    ),
  },
  identifier: {
    attribute: "identifier",
    ...plainTextProp(
      'Grant or programme number (`"GEPRIS 408011764"`), for structured data (`identifier`).',
    ),
  },
  image: {
    attribute: "image",
    ...imageUrlProp(
      "Representative image (a URL or a DokuWiki media ID such as `add:team.jpg`) for structured data (`image`). Defaults to the page's first recorded image. Never used as the logo.",
    ),
  },
  logo: {
    attribute: "logo",
    ...imageUrlProp(
      "Logo (a URL or a DokuWiki media ID such as `add:logo.png`) for structured data (`logo`) - the image search engines show next to the organization.",
    ),
  },
  socialImage: {
    attribute: "social-image",
    ...imageUrlProp(
      "Open Graph / Twitter preview image (ideally 1200×630, a URL or media ID). Defaults to `image`, then the page's first recorded image.",
    ),
  },
  socialImageAlt: {
    attribute: "social-image-alt",
    ...plainTextProp(
      "Alternative text of the preview image (`og:image:alt`, `twitter:image:alt`).",
    ),
  },
  entity: enumProp(
    "entity",
    ENTITY_TYPES,
    "ResearchProject",
    "The schema.org type of the page's main entity: an organization (`ResearchProject`, `Organization`, `ResearchOrganization`, `EducationalOrganization`, `CollegeOrUniversity`), a `Person`, or a work (`ScholarlyArticle`, `Article`, `TechArticle`, `Report`, `Thesis`, `Book`, `Dataset`, `SoftwareSourceCode`, `CreativeWork`). Only the properties valid for the type are written; a `Person` page is a `ProfilePage` unless `page-type` says otherwise. A `ResearchProject` is itself an organization, so on the start page it is also the site's publisher.",
  ),
  pageType: enumProp(
    "page-type",
    PAGE_TYPES,
    "WebPage",
    "The schema.org type of the page itself (`WebPage`, `AboutPage`, `CollectionPage`, `ContactPage`, `ProfilePage`, `FAQPage`, `ItemPage`, `SearchResultsPage`). Left out, it is `ProfilePage` for a `Person` entity, `CollectionPage` for a page that is just a card grid, else `WebPage`.",
  ),
  alternateName: {
    attribute: "alternate-name",
    ...plainTextProp(
      'Other names people search for, comma-separated (`"PROM, SPP 2115"`) - schema.org `alternateName`, also offered as the site\'s alternate name on the start page.',
    ),
  },
  description: {
    attribute: "description",
    ...plainTextProp(
      "The entity's description, and the page's meta description and link-preview text. Defaults to the page's own abstract (its `~~META:description abstract~~`).",
    ),
  },
  url: {
    attribute: "url",
    ...navigationUrlProp(
      "The entity's canonical URL when it is not this page (an external programme website).",
    ),
  },
  title: {
    attribute: "title",
    ...plainTextProp(
      "The page's title for search and sharing (`name`, `og:title`) when it should differ from the wiki page title. Defaults to the page title.",
    ),
  },
  headline: {
    attribute: "headline",
    ...plainTextProp(
      "An article-type entity's headline (at most 110 characters recommended). Defaults to the entity name.",
    ),
  },
  abstract: {
    attribute: "abstract",
    ...plainTextProp(
      "A work-type entity's abstract (`abstract`). Defaults to nothing: the description is the page's abstract.",
    ),
  },
  legalName: {
    attribute: "legal-name",
    ...plainTextProp("An organization's official name (`legalName`)."),
  },
  slogan: {
    attribute: "slogan",
    ...plainTextProp("A tagline (`slogan`)."),
  },
  email: {
    attribute: "email",
    ...plainTextProp(
      "A contact e-mail address (`email`). Validated; an invalid address is left out.",
    ),
  },
  telephone: {
    attribute: "telephone",
    ...plainTextProp("A contact telephone number (`telephone`)."),
  },
  address: {
    attribute: "address",
    ...plainTextProp(
      'A postal address, `;`-separated: `"street; locality; region; postal code; country"`. Fewer parts fill from the left (`"Auf dem Huegel 20; Bonn"`).',
    ),
  },
  jobTitle: {
    attribute: "job-title",
    ...plainTextProp("For a `Person`: the job title (`jobTitle`)."),
  },
  ror: {
    attribute: "ror",
    ...plainTextProp(
      "An organization's ROR id (`03yrm5c26` or `https://ror.org/03yrm5c26`): added to `sameAs` and `identifier`.",
    ),
  },
  orcid: {
    attribute: "orcid",
    ...plainTextProp(
      "A person's ORCID iD (`0000-0002-1825-0097`): added to `sameAs` and `identifier`.",
    ),
  },
  wikidata: {
    attribute: "wikidata",
    ...plainTextProp("The entity's Wikidata item (`Q42`): added to `sameAs`."),
  },
  doi: {
    attribute: "doi",
    ...plainTextProp(
      "A work-type entity's DOI (`10.5194/acp-26-1` or its doi.org URL): `identifier`, `sameAs` and Google Scholar's `citation_doi`.",
    ),
  },
  isbn: {
    attribute: "isbn",
    ...plainTextProp("A `Book`'s ISBN (`isbn`)."),
  },
  fundingId: {
    attribute: "funding-id",
    ...plainTextProp(
      "The grant number of the funding (`GEPRIS 408011764`): written as a `MonetaryGrant` with the `funder`.",
    ),
  },
  sponsor: {
    attribute: "sponsor",
    ...plainTextProp(
      "Sponsor organizations, `;`-separated, each `Name` or `Name | https://…` (`sponsor`).",
    ),
  },
  author: {
    attribute: "author",
    ...plainTextProp(
      'The author(s), `;`-separated, each `Name`, `Name | https://…` or `Name | 0000-0002-1825-0097` (an ORCID iD): `"Doe, Jane | 0000-0002-1825-0097; {Working Group X}"`. Braces mark an organization. On a work: `author`; on an organization: a `member` role. Also `<meta name="author">` and Scholar\'s `citation_author`.',
    ),
  },
  creator: {
    attribute: "creator",
    ...plainTextProp("The creator(s), written like `author`."),
  },
  contributor: {
    attribute: "contributor",
    ...plainTextProp("The contributor(s), written like `author`."),
  },
  editor: {
    attribute: "editor",
    ...plainTextProp("The editor(s), written like `author`."),
  },
  principalInvestigator: {
    attribute: "principal-investigator",
    ...plainTextProp(
      "The principal investigator(s), written like `author` (an organization `member` role named `Principal investigator`).",
    ),
  },
  maintainer: {
    attribute: "maintainer",
    ...plainTextProp("The maintainer(s), written like `author`."),
  },
  datePublished: {
    attribute: "date-published",
    ...plainTextProp(
      "Publication date - `YYYY`, `YYYY-MM`, `YYYY-MM-DD` or an ISO 8601 date-time. Never guessed: without it the page has no `datePublished` (a file's creation time is not a publication date; see the `seo_publish_dates` setting).",
    ),
  },
  dateModified: {
    attribute: "date-modified",
    ...plainTextProp(
      "Last modification date. Defaults to the page's last edit.",
    ),
  },
  dateCreated: {
    attribute: "date-created",
    ...plainTextProp("Creation date of a work-type entity (`dateCreated`)."),
  },
  inLanguage: {
    attribute: "in-language",
    ...plainTextProp(
      "The language of the page's content as a BCP 47 tag (`de`, `en-GB`). Defaults to the wiki's language.",
    ),
  },
  license: {
    attribute: "license",
    ...plainTextProp(
      "The content's licence: a URL, or a name such as `CC BY 4.0` (mapped to its deed), `CC0`, `MIT`. Other text is written as the `copyrightNotice`.",
    ),
  },
  copyrightHolder: {
    attribute: "copyright-holder",
    ...plainTextProp("The copyright holder, written like `sponsor`."),
  },
  copyrightYear: {
    attribute: "copyright-year",
    ...plainTextProp("The copyright year (`2026`)."),
  },
  genre: {
    attribute: "genre",
    ...plainTextProp("A work-type entity's genre (`genre`)."),
  },
  about: {
    attribute: "about",
    ...plainTextProp(
      "What the work is about, comma-separated topics (`about`, as named `Thing`s).",
    ),
  },
  mentions: {
    attribute: "mentions",
    ...plainTextProp("What the work mentions, comma-separated (`mentions`)."),
  },
  isAccessibleForFree: {
    attribute: "is-accessible-for-free",
    ...plainTextProp(
      "`true` or `false`: whether the content is free to read (`isAccessibleForFree`).",
    ),
  },
  speakable: {
    attribute: "speakable",
    ...plainTextProp(
      "CSS selectors, comma-separated, of the parts a voice assistant may read aloud (`speakable`).",
    ),
  },
  breadcrumbName: {
    attribute: "breadcrumb-name",
    ...plainTextProp(
      "The last breadcrumb's name when it should differ from the page title.",
    ),
  },
  robots: {
    attribute: "robots",
    ...plainTextProp(
      "Robots directives, comma-separated, that replace DokuWiki's own: `index`, `noindex`, `follow`, `nofollow`, `noarchive`, `nosnippet`, `noimageindex`, `notranslate`, `max-snippet:N`, `max-image-preview:none|standard|large`, `max-video-preview:N`.",
    ),
  },
  canonical: {
    attribute: "canonical",
    ...navigationUrlProp(
      'The page\'s canonical URL when it is a copy of another page (replaces the `<link rel="canonical">` DokuWiki writes).',
    ),
  },
  socialTitle: {
    attribute: "social-title",
    ...plainTextProp(
      "The link preview's title (`og:title`, `twitter:title`) when it should differ from the page title.",
    ),
  },
  socialDescription: {
    attribute: "social-description",
    ...plainTextProp(
      "The link preview's description (`og:description`, `twitter:description`) when it should differ from the page description.",
    ),
  },
  ogType: {
    attribute: "og-type",
    ...plainTextProp(
      "Open Graph type: `website`, `article` or `profile`. Defaults to `website` for the start page, `profile` for a `Person`, else `article`.",
    ),
  },
  twitterCard: {
    attribute: "twitter-card",
    ...plainTextProp(
      "`summary` or `summary_large_image`. Defaults to the large card when the page has a share image that is not the site logo.",
    ),
  },
  twitterSite: {
    attribute: "twitter-site",
    ...plainTextProp(
      "The site's Twitter / X handle (`@prom_spp`; `twitter:site`). Defaults to the wiki's `seo_twitter_site` setting.",
    ),
  },
  twitterCreator: {
    attribute: "twitter-creator",
    ...plainTextProp("The author's Twitter / X handle (`twitter:creator`)."),
  },
  scholarTags: enumProp(
    "scholar-tags",
    ["auto", "on", "off"],
    "auto",
    "Google Scholar `citation_*` tags (title, authors, date, DOI and one `citation_reference` per reference). `auto` writes them for scholarly entities (`ScholarlyArticle`, `Report`, `Thesis`, `Book`, `TechArticle`) that have a title, an author and a date; Scholar ignores incomplete sets, so none are written otherwise.",
  ),
  jsonLd: {
    attribute: "json-ld",
    ...plainTextProp(
      "Additional schema.org JSON-LD: one JSON object or a list, merged into the page's graph by `@id` (so it can extend a generated node, such as the main entity `<page>#/schema/entity/main`) - for anything the props above do not cover (`FAQPage` questions, `Event`s). Every value is checked like generated data: an object without a `@type` and invalid URLs, dates and languages are dropped.",
    ),
  },
  extraMeta: {
    attribute: "extra-meta",
    ...plainTextProp(
      'Additional `<meta>` tags, `;`-separated `name=value` pairs, for `author`, `theme-color`, `application-name`, `publisher`, `color-scheme`, `referrer`, and Dublin Core `DC.*` / `DCTERMS.*`: `"DC.rights=CC BY 4.0; theme-color=#0b3d91"`.',
    ),
  },
} as const;
