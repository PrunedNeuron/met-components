<?php
/**
 * Configuration metadata for the met-components plugin.
 */

$meta['seo_all_pages'] = ['onoff'];

$meta['seo_cards'] = ['onoff'];

$meta['math_delimiters'] = ['multichoice', '_choices' => ['components', 'everywhere', 'off']];

$meta['image_optimize'] = ['onoff'];
$meta['image_formats'] = ['string', '_pattern' => '/^(avif|webp)(,\s*(avif|webp))*$/i'];
$meta['image_cache_max_mb'] = ['numeric', '_min' => 16];
$meta['image_max_pixels'] = ['numeric', '_min' => 1000000];
$meta['image_max_encodes'] = ['numeric', '_min' => 1, '_max' => 8];
