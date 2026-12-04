<?php

/**
 * Serves AVIF/WebP derivatives THROUGH core DokuWiki's fetch.php instead of
 * a plugin endpoint of its own:
 *
 *   lib/exe/fetch.php?media=ns:file.png&w=640&f=avif&tok=...
 *
 * Core has already, before MEDIA_RESIZE fires, parsed the request, checked
 * the media ACL for the current user and verified the resize token (HMAC of
 * id+w+h). We only swap which file it sends - core then does the rest for
 * the derivative exactly as for any media file: ACL on every request
 * (cache hit or 304), Last-Modified/ETag/304, Range, X-Sendfile,
 * Cache-Control public/private from the media's anonymous readability,
 * CSP, and our own CORS hook (action.php).
 *
 * The format is an explicit URL parameter, never content negotiation, so
 * every cache in between keys correctly without `Vary`.
 *
 * Whatever goes wrong (no codec, unwritable cache, busy encoder, corrupt
 * source) we return false and core serves the ordinary same-format resize
 * or the original: a visitor gets a picture either way, never an error.
 */
final class metcomponents_image_handler
{
    /** Query parameter: output format. */
    public const PARAM_FORMAT = 'f';

    /** Query parameter: fidelity (`h` high, `l` lossless). */
    public const PARAM_FIDELITY = 'fd';

    private const FIDELITY_CODES = ['h' => 'high', 'l' => 'lossless'];

    /** @var list<array{string, int, string, string}> */
    private static array $warm = [];

    private static bool $warmScheduled = false;

    /**
     * MEDIA_RESIZE (BEFORE). Returns true when `$data` now points at a
     * derivative (and core's own resize must be skipped).
     *
     * @param array<string, mixed> $data
     */
    public static function resize(array &$data): bool
    {
        global $INPUT;
        $format = strtolower((string) $INPUT->str(self::PARAM_FORMAT));
        if ($format === '' || !isset(metcomponents_image_policy::FORMATS[$format])) {
            return false;
        }
        $width = (int) ($data['width'] ?? 0);
        if (
            !metcomponents_image_policy::enabled()
            || !in_array($format, metcomponents_image_policy::formats(), true)
            || ($data['status'] ?? 200) > 203
            || $width < 1
            || (int) ($data['height'] ?? 0) !== 0
            || $INPUT->int('rev') !== 0
            || !is_string($data['media'] ?? null)
            || media_isexternal($data['media'])
            || !metcomponents_image_codecs::supports($format)
        ) {
            return false;
        }
        $source = metcomponents_image_source::describe($data['media']);
        if (
            $source === null
            || $source['file'] !== $data['file']
            || !metcomponents_image_source::eligible($source)
            || !metcomponents_image_policy::isAllowedWidth($width, $source['width'])
        ) {
            return false;
        }
        $fidelity = self::FIDELITY_CODES[$INPUT->str(self::PARAM_FIDELITY)] ?? 'auto';
        $file = metcomponents_image_store::obtain($source, $width, $format, $fidelity);
        if ($file === null) {
            return false;
        }
        $data['file'] = $file;
        $data['mime'] = metcomponents_image_policy::FORMATS[$format];
        $data['ext'] = $format;
        $data['orig'] = preg_replace('/\.[^.]+$/', '', (string) ($data['orig'] ?? 'image')) . '.' . $format;
        return true;
    }

    /** Media replaced or deleted: drop every derivative of it. */
    public static function purge(string $id): void
    {
        metcomponents_image_store::purge(cleanID($id));
        metcomponents_image_source::forget();
    }

    /**
     * Encodes a few likely candidates of an image that is about to be
     * shown above the fold, AFTER the page has been sent (so only where
     * PHP can end the response early - FPM) and within a small time
     * budget. The first visitor then finds them already cached.
     *
     * @param list<string> $urls derivative URLs (as in a rendered srcset)
     */
    public static function warm(array $urls): void
    {
        if (!function_exists('fastcgi_finish_request') || !metcomponents_image_policy::enabled()) {
            return;
        }
        foreach ($urls as $url) {
            $query = [];
            parse_str((string) parse_url($url, PHP_URL_QUERY), $query);
            $format = $query[self::PARAM_FORMAT] ?? null;
            if (is_string($query['media'] ?? null) && is_string($format) && isset($query['w'])) {
                $fidelity = self::FIDELITY_CODES[$query[self::PARAM_FIDELITY] ?? ''] ?? 'auto';
                self::$warm[] = [cleanID($query['media']), (int) $query['w'], $format, $fidelity];
            }
        }
        if (self::$warm !== [] && !self::$warmScheduled) {
            self::$warmScheduled = true;
            register_shutdown_function(static function (): void {
                fastcgi_finish_request();
                $deadline = microtime(true) + 6.0;
                foreach (array_slice(self::$warm, 0, 4) as [$id, $width, $format, $fidelity]) {
                    $source = metcomponents_image_source::describe($id);
                    if (
                        microtime(true) > $deadline
                        || $source === null
                        || !metcomponents_image_source::eligible($source)
                        || !metcomponents_image_policy::isAllowedWidth($width, $source['width'])
                        || !metcomponents_image_codecs::supports($format)
                    ) {
                        continue;
                    }
                    metcomponents_image_store::obtain($source, $width, $format, $fidelity);
                }
            });
        }
    }
}
