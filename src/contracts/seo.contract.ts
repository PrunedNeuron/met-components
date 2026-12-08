import { defineComponentContract } from "./componentContract";
import {
  type EntityMetadataProps,
  entityMetadataProps,
  plainTextProp,
} from "./entityMetadata.shared";

export type SeoProps = EntityMetadataProps & {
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
    ...entityMetadataProps,
    siteName: {
      attribute: "site-name",
      ...plainTextProp(
        "Start page only: the site's name in search results (schema.org `WebSite.name`, `og:site_name`). Defaults to the wiki title.",
      ),
    },
  },
});
