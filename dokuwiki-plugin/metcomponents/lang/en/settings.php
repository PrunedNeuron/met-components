<?php
/**
 * English strings for the met-components plugin settings.
 */

$lang['seo_all_pages'] = 'Add search and sharing metadata (meta description, Open Graph, structured data) to every page, not only to pages that use a met component.';

$lang['seo_cards'] = 'Describe each card grid\'s cards as a structured-data list (schema.org ItemList). A grid or card can opt out with schema="none".';

$lang['image_optimize'] = 'Serve responsive AVIF/WebP versions of local images (made on demand, cached; originals are never changed).';
$lang['image_formats'] = 'Modern image formats to offer, comma separated, preferred first (avif, webp). Formats this server cannot encode are skipped.';
$lang['image_cache_max_mb'] = 'Size limit of the derivative image cache in MB; least recently used files are removed first.';
$lang['image_max_pixels'] = 'Largest source image (in pixels) that is converted; bigger ones are served unchanged.';
$lang['image_max_encodes'] = 'How many images may be converted at the same moment.';
$lang['math_delimiters'] = 'Delimited math ($…$, $$…$$, \(…\), \[…\], equation environments) written in wiki text.';
$lang['math_delimiters_o_components'] = 'Render it with the components inside met-component content only';
$lang['math_delimiters_o_everywhere'] = 'Render it with the components on every page';
$lang['math_delimiters_o_off'] = 'Leave it alone';
