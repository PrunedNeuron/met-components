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
};

export const plainTextProp = (description: string) =>
  ({
    kind: "string",
    configurableDefault: false,
    inheritable: false,
    security: "plain-text",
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
} as const;
