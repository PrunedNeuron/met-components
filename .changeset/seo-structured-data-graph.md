---
"met-components": minor
---

Search and sharing data rebuilt as one validated, connected graph:

- The page head carries a single JSON-LD `@graph` with unique absolute `@id`s and `{"@id"}` references: `WebPage`, `WebSite`, publisher, main entity, figures, galleries, sections, tabs, tables, references, bibliographies and cross-reference `mentions`. Invalid values (relative URLs, bad dates or languages, dangling references, nodes missing required properties) are removed instead of emitted.
- Nothing is written for pages that do not exist, old revisions, hidden pages or non-view actions; `og:url`, the graph and `canonical` use the same URL as DokuWiki core; other plugins' tags are respected, explicit props replace them.
- `<met seo>` takes the full set of page, entity (`ResearchProject`, `Organization`, `Person`, `ScholarlyArticle`, `Article`, `Dataset`, …), people, identifier, social, robots and canonical props, plus `json-ld` and `extra-meta` escape hatches. Component props (`schema`, `schema-id`, attribution props on figures and slides, new reference fields) override what is derived automatically.
- Open Graph, Twitter and article/profile tags are generated from the same facts; share images are always raster files with their real size and alt text; Google Scholar `citation_*` tags (with one `citation_reference` per reference) for scholarly pages.
- Publication dates are no longer guessed from file times. New settings: `seo_scholar_tags`, `seo_publish_dates`, `seo_twitter_site`, `seo_limit`, `seo_debug`.
- Per-page recording state no longer leaks between pages rendered in one PHP process.
