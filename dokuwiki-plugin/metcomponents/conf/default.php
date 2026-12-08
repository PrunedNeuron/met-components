<?php
/**
 * Default settings for the met-components plugin.
 */

// Search and sharing metadata (meta description, Open Graph / Twitter card,
// schema.org WebPage with breadcrumb and site identity) on every page view,
// not only on pages that use a met component.
$conf['seo_all_pages'] = 1;

// Describe each <met card-grid>'s cards as a schema.org ItemList in the page's
// JSON-LD. A grid or card can opt out with schema="none".
$conf['seo_cards'] = 1;
$conf['seo_scholar_tags'] = 'auto';
$conf['seo_publish_dates'] = 'explicit';
$conf['seo_twitter_site'] = '';
$conf['seo_debug'] = 0;
$conf['seo_limit'] = 60;

// Delimited math ($…$, $$…$$, \(…\), \[…\], equation environments) in wiki
// text: 'components' renders it as <met-math> inside met-component content
// and leaves it to any other math plugin elsewhere; 'everywhere' renders it
// as <met-math> on every page; 'off' leaves it alone.
$conf['math_delimiters'] = 'components';

// Responsive images (inc/image/): AVIF/WebP derivatives of local media,
// made on demand and cached under <cachedir>/metcomponents-img.
$conf['image_optimize'] = 1;
// Output formats, comma separated, preferred first. Formats this server
// cannot encode are skipped automatically.
$conf['image_formats'] = 'avif,webp';
// Upper bound of the derivative cache; least recently used files go first.
$conf['image_cache_max_mb'] = 512;
// Sources with more pixels than this are never decoded (decompression bombs).
$conf['image_max_pixels'] = 50000000;
// Derivatives encoded at the same moment, across all requests.
$conf['image_max_encodes'] = 2;
