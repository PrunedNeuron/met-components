<?php

/**
 * Loads the responsive-image subsystem (inc/image/).
 *
 * It needs PHP 8.1 (imageavif(), IMG_WEBP_LOSSLESS, `match`); DokuWiki
 * "Mort" itself requires 8.2. On an older PHP this file loads nothing, the
 * classes never exist, and every caller falls back to the plain,
 * unoptimized markup - so the rest of the plugin still parses and runs.
 */
if (PHP_VERSION_ID >= 80100) {
    foreach (['policy', 'codecs', 'store', 'source', 'handler', 'markup'] as $metcomponentsImageFile) {
        require_once __DIR__ . '/' . $metcomponentsImageFile . '.php';
    }
    unset($metcomponentsImageFile);
}
