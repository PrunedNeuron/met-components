<?php
/**
 * English strings for the met-components plugin settings.
 */

$lang['seo_all_pages'] = 'Add search and sharing metadata (meta description, Open Graph, structured data) to every page, not only to pages that use a met component.';

$lang['seo_cards'] = 'Describe each card grid\'s cards as a structured-data list (schema.org ItemList). A grid or card can opt out with schema="none".';
$lang['seo_scholar_tags'] = 'Google Scholar (Highwire) citation_* tags: "auto" writes them on pages whose main entity is a scholarly work (ScholarlyArticle, Report, Thesis, Book, TechArticle), "on" on every page that names an author and a date, "off" never. A page can override with <met seo scholar-tags>.';
$lang['seo_publish_dates'] = 'Where a page\'s publication date comes from: "explicit" only from <met seo date-published>; "created" also from the page\'s creation time. A file\'s creation time is not a publication date, so the default is "explicit".';
$lang['seo_twitter_site'] = 'The wiki\'s Twitter / X handle (twitter:site), e.g. @prom_spp. Empty for none. A page can override with <met seo twitter-site>.';
$lang['seo_debug'] = 'Add a JSON script (#met-seo-problems) to the page head listing what the structured-data validator removed and why.';
$lang['seo_limit'] = 'The most figures, references, tables, galleries and cards described per page in structured data (default 60).';

$lang['image_optimize'] = 'Serve responsive AVIF/WebP versions of local images (made on demand, cached; originals are never changed).';
$lang['image_formats'] = 'Modern image formats to offer, comma separated, preferred first (avif, webp). Formats this server cannot encode are skipped.';
$lang['image_cache_max_mb'] = 'Size limit of the derivative image cache in MB; least recently used files are removed first.';
$lang['image_max_pixels'] = 'Largest source image (in pixels) that is converted; bigger ones are served unchanged.';
$lang['image_max_encodes'] = 'How many images may be converted at the same moment.';
$lang['math_delimiters'] = 'Delimited math ($…$, $$…$$, \(…\), \[…\], equation environments) written in wiki text.';
$lang['math_delimiters_o_components'] = 'Render it with the components inside met-component content only';
$lang['math_delimiters_o_everywhere'] = 'Render it with the components on every page';
$lang['math_delimiters_o_off'] = 'Leave it alone';
