import { defineComponentContract } from "./componentContract";
import {
  type EntityMetadataProps,
  entityMetadataProps,
  plainTextProp,
} from "./entityMetadata.shared";
import { enumProp } from "./layout.shared";

export type SeoProps = EntityMetadataProps & {
  entity?: "ResearchProject" | "Organization";
  pageType?:
    | "WebPage"
    | "AboutPage"
    | "CollectionPage"
    | "ContactPage"
    | "ProfilePage";
  alternateName?: string;
  description?: string;
  url?: string;
  siteName?: string;
};

/**
 * `<met seo>` - the page's search and sharing metadata, written once in the
 * page source and emitted in the document head as a schema.org JSON-LD
 * graph plus Open Graph and Twitter card tags. It renders nothing in the
 * page body and loads nothing in the browser.
 *
 * On the wiki's start page it also defines the site's identity: the
 * `WebSite` (its name in search results) and the organization that
 * publishes it (name, logo, `sameAs`), which every other page then
 * references by `@id`.
 */
export const seoContract = defineComponentContract<SeoProps>()({
  name: "seo",
  tag: "met-seo",
  dokuwiki: { content: "leaf", paragraph: "block", metadata: true },
  props: {
    entity: enumProp(
      "entity",
      ["ResearchProject", "Organization"],
      "ResearchProject",
      "The schema.org type of the page's main entity. A `ResearchProject` is itself an organization, so on the start page it is also the site's publisher.",
    ),
    pageType: enumProp(
      "page-type",
      ["WebPage", "AboutPage", "CollectionPage", "ContactPage", "ProfilePage"],
      "WebPage",
      "The schema.org type of the page itself.",
    ),
    ...entityMetadataProps,
    alternateName: {
      attribute: "alternate-name",
      ...plainTextProp(
        'Other names people search for, comma-separated (`"PROM, SPP 2115"`) - schema.org `alternateName`, also offered as the site\'s alternate name on the start page.',
      ),
    },
    description: {
      attribute: "description",
      ...plainTextProp(
        "The entity's description. Defaults to the page's own description (its `~~META~~` abstract).",
      ),
    },
    url: {
      attribute: "url",
      kind: "string",
      configurableDefault: false,
      inheritable: false,
      security: "navigation-url",
      description:
        "The entity's canonical URL when it is not this page (an external programme website).",
    },
    siteName: {
      attribute: "site-name",
      ...plainTextProp(
        "Start page only: the site's name in search results (schema.org `WebSite.name`, `og:site_name`). Defaults to the wiki title.",
      ),
    },
  },
});
