/**
 * Structured-data props shared across components: the `schema` override
 * (a component can opt out of the page's JSON-LD, like `<met card
 * schema="none">`), and the image attribution props `<met figure>` and
 * `<met slide>` both feed into their `ImageObject`.
 *
 * None of these is displayed: the DokuWiki plugin reads them while it
 * builds the page's structured data (dokuwiki-plugin/metcomponents/inc/
 * seo-build.php).
 */

import { plainTextProp } from "./entityMetadata.shared";

export type SchemaProps = {
  /**
   * Structured data: `auto` (default) describes the component in the page's
   * JSON-LD; `none` leaves it out.
   */
  schema?: "auto" | "none";
};

export type SchemaIdProps = SchemaProps & {
  /**
   * Stable identity of the component's JSON-LD node (`<page>#/schema/…/ID`).
   * Defaults to its `id`, else its order on the page.
   */
  schemaId?: string;
};

export type ImageStructuredDataProps = SchemaIdProps & {
  /** Photographer or author of the image, `;`-separated (`creator`). */
  creator?: string;
  /** Copyright holder (`copyrightHolder`). */
  copyrightHolder?: string;
  /** Copyright year (`copyrightYear`). */
  copyrightYear?: string;
  /** A page where the image can be licensed (`acquireLicensePage`). */
  acquireLicensePage?: string;
  /** Marks the page's representative image (`representativeOfPage`). */
  representative?: boolean;
  /** Comma-separated keywords (`keywords`). */
  keywords?: string;
  /** When the image was made (`dateCreated`). */
  dateCreated?: string;
};

const schemaProp = (what: string) =>
  ({
    attribute: "schema",
    kind: "enum",
    values: ["auto", "none"],
    configurableDefault: false,
    inheritable: false,
    security: "none",
    description: `Structured data. \`auto\` (default): ${what} is described in the page's JSON-LD. \`none\`: leave it out. Applied by the DokuWiki plugin when it builds the page's structured data; it has no visual effect.`,
  }) as const;

/** Contract entry for {@link SchemaProps}. */
export const schemaProps = (what: string) =>
  ({ schema: schemaProp(what) }) as const;

/** Contract entries for {@link SchemaIdProps}. */
export const schemaIdProps = (what: string) =>
  ({
    schema: schemaProp(what),
    schemaId: {
      attribute: "schema-id",
      ...plainTextProp(
        "The identity of this component's JSON-LD node: `<page>#/schema/…/<value>`. Defaults to its `id`, else its position on the page. Set it to link to the node from another page's structured data or from `json-ld`.",
      ),
    },
  }) as const;

/** Contract entries for {@link ImageStructuredDataProps} (without `creator`, `schema`, `schemaId`). */
export const imageAttributionProps = {
  copyrightHolder: {
    attribute: "copyright-holder",
    ...plainTextProp(
      "Copyright holder of the image, `;`-separated, each `Name` or `Name | https://…` (`copyrightHolder`). Written with the year as the `copyrightNotice` unless the licence is text.",
    ),
  },
  copyrightYear: {
    attribute: "copyright-year",
    ...plainTextProp("Copyright year of the image (`copyrightYear`)."),
  },
  acquireLicensePage: {
    attribute: "acquire-license-page",
    kind: "string",
    configurableDefault: false,
    inheritable: false,
    security: "navigation-url",
    description:
      "A page where the image can be licensed or its terms read (`acquireLicensePage`) - Google's licensable-image badge needs it with `license`.",
  },
  representative: {
    attribute: "representative",
    kind: "boolean",
    default: false,
    configurableDefault: false,
    inheritable: false,
    security: "none",
    description:
      "Marks this as the page's representative image (`representativeOfPage`); the page's share image prefers it.",
  },
  keywords: {
    attribute: "keywords",
    ...plainTextProp("Comma-separated keywords of the image (`keywords`)."),
  },
  dateCreated: {
    attribute: "date-created",
    ...plainTextProp(
      "When the image was made - `YYYY`, `YYYY-MM`, `YYYY-MM-DD` (`dateCreated`).",
    ),
  },
} as const;

/** `creator` for components that have no `creator` of their own yet. */
export const imageCreatorProp = {
  creator: {
    attribute: "creator",
    ...plainTextProp(
      "Photographer or author of the image, `;`-separated, each `Name`, `Name | https://…` or `Name | <ORCID iD>` (`creator`). Also the credit when `credit` is not set.",
    ),
  },
} as const;
