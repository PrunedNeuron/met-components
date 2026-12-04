<?php

/**
 * Turns an authored image `src` into responsive markup. Components give it
 * only what is theirs - the layout's `sizes`, how wide the image is shown,
 * whether it is lazy - and never build candidates, URLs or formats
 * themselves.
 */
final class metcomponents_image_markup
{
    /** Raster types DokuWiki's own fetch.php can resize (the JPEG/PNG/original fallback ladder). */
    private const CORE_RESIZABLE = ['jpg', 'jpeg', 'png', 'gif', 'webp'];

    /** @var array<string, array<string, mixed>|null> */
    private static array $plans = [];

    /**
     * What to emit for one image:
     *  - `width`/`height`: the real size (no layout shift);
     *  - `fallbackSrcset`: same-format resized copies for the `<img>`
     *    (through core DokuWiki, capped where core stops resizing), or null;
     *  - `sources`: one `{type, srcset}` per modern format this server can
     *    really encode, in preference order, each a width ladder.
     *
     * Null when the image is not ours to optimize (external, SVG, animated,
     * tiny, missing, unreadable, or switched off): the caller keeps the
     * markup it would have written anyway.
     *
     * @return array{id: string, width: int, height: int, fallbackSrcset: string|null, sources: list<array{type: string, srcset: string}>}|null
     */
    public static function plan(string $src, ?int $displayCss = null, string $fidelity = 'auto', bool $optimize = true): ?array
    {
        if (!function_exists('ml') || !function_exists('cleanID')) {
            return null;
        }
        $key = implode('|', [$src, $displayCss ?? '', $fidelity, $optimize ? 1 : 0, metcomponents_image_policy::enabled() ? 1 : 0]);
        if (array_key_exists($key, self::$plans)) {
            return self::$plans[$key];
        }
        self::$plans[$key] = null;
        $id = metcomponents_image_source::mediaId($src);
        $source = $id === null ? null : metcomponents_image_source::describe($id);
        if ($id === null || $source === null) {
            return null;
        }
        $plan = [
            'id' => $source['id'],
            'width' => $source['width'],
            'height' => $source['height'],
            'fallbackSrcset' => null,
            'sources' => [],
        ];
        if (!$optimize || !metcomponents_image_policy::enabled() || !metcomponents_image_source::eligible($source)) {
            return self::$plans[$key] = $plan;
        }
        $original = metcomponents_component_manifest::isMediaId($src)
            ? ml($source['id'], '', true, '&', false)
            : $src;
        $plan['fallbackSrcset'] = in_array($source['ext'], self::CORE_RESIZABLE, true)
            ? self::fallbackSrcset($source, $original, $displayCss)
            : null;
        $plan['sources'] = self::sources($source, $original, $displayCss, $fidelity);
        return self::$plans[$key] = $plan;
    }

    /**
     * `sizes` for a lazy image: `auto` lets the browser use the width the
     * layout really gave it, with `$sizes` as the accurate fallback for
     * browsers that do not know `auto`. `auto` is only valid on a lazy
     * image with its real dimensions, so anything else keeps `$sizes`.
     */
    public static function effectiveSizes(?string $sizes, bool $lazy, bool $hasDimensions): ?string
    {
        if ($sizes === null || $sizes === '' || str_starts_with($sizes, 'auto')) {
            return $sizes;
        }
        return $lazy && $hasDimensions ? 'auto, ' . $sizes : $sizes;
    }

    /**
     * A `<picture slot="met-fallback">` (or, with no sources, the bare
     * `<img slot="met-fallback">` it always was); `$slot` false for markup
     * that is not a custom element's fallback (a logo).
     *
     * @param array<string, string> $img the `<img>`'s attributes (no `slot`)
     * @param list<array{type: string, srcset: string}> $sources
     */
    public static function html(array $img, array $sources, ?string $sizes, bool $slot = true): string
    {
        $tag = static fn (string $name, array $attrs): string => metcomponents_component_manifest::imageTag($name, $attrs);
        if ($sources === []) {
            return $tag('img', ($slot ? ['slot' => 'met-fallback'] : []) + $img);
        }
        $html = $slot ? '<picture slot="met-fallback">' : '<picture>';
        foreach ($sources as $source) {
            $html .= $tag('source', array_filter([
                'type' => $source['type'],
                'srcset' => $source['srcset'],
                'sizes' => $sizes,
            ], static fn (?string $v): bool => $v !== null && $v !== ''));
        }
        return $html . $tag('img', $img) . '</picture>';
    }

    /** Tests: forget memoized plans. */
    public static function reset(): void
    {
        self::$plans = [];
    }

    /**
     * @param array{id: string, width: int, ext: string} $source
     */
    private static function fallbackSrcset(array $source, string $original, ?int $displayCss): ?string
    {
        $width = $source['width'];
        $entries = [];
        foreach (metcomponents_image_policy::ladder($width, $displayCss, metcomponents_image_policy::CORE_MAX_WIDTH) as $rung) {
            if ($rung < $width) {
                $entries[] = ml($source['id'], ['w' => $rung], true, '&', false) . ' ' . $rung . 'w';
            }
        }
        if ($entries === []) {
            return null;
        }
        $entries[] = $original . ' ' . $width . 'w';
        return implode(', ', $entries);
    }

    /**
     * @param array{id: string, width: int, ext: string, mime: string} $source
     * @return list<array{type: string, srcset: string}>
     */
    private static function sources(array $source, string $original, ?int $displayCss, string $fidelity): array
    {
        $rungs = metcomponents_image_policy::ladder($source['width'], $displayCss);
        $more = [];
        $fidelity = metcomponents_image_policy::normalizeFidelity($fidelity);
        if ($fidelity !== 'auto') {
            $more[metcomponents_image_handler::PARAM_FIDELITY] = $fidelity === 'high' ? 'h' : 'l';
        }
        $sources = [];
        foreach (metcomponents_image_policy::formats() as $format) {
            if (!metcomponents_image_codecs::supports($format, $source['mime'])) {
                continue;
            }
            // Re-encoding a file into its own format at its own size gains nothing.
            $same = $format === $source['ext'];
            $usable = $same
                ? array_values(array_filter($rungs, static fn (int $w): bool => $w < $source['width']))
                : $rungs;
            if ($usable === []) {
                continue;
            }
            $entries = array_map(
                static fn (int $w): string => ml(
                    $source['id'],
                    [metcomponents_image_handler::PARAM_FORMAT => $format, 'w' => $w] + $more,
                    true,
                    '&',
                    false,
                ) . ' ' . $w . 'w',
                $usable,
            );
            if ($same) {
                // The original is this format's full-resolution candidate.
                $entries[] = $original . ' ' . $source['width'] . 'w';
            }
            $sources[] = ['type' => metcomponents_image_policy::FORMATS[$format], 'srcset' => implode(', ', $entries)];
        }
        return $sources;
    }
}
