<?php

/**
 * The one place that decides HOW images are optimized: which formats, which
 * widths, how hard to encode, and the resource limits. Everything else in
 * inc/image/ (resolver, codecs, store, handler, markup) asks this class and
 * never hard-codes a number.
 *
 * Defaults come from scripts/benchmark-images.py (results in
 * docs/IMAGE_OPTIMIZATION.md) measured on real production figures:
 *
 *  - photos: AVIF q60 is ~40% smaller than JPEG q75 at equal PSNR; WebP q80
 *    is roughly JPEG-sized, kept as the fallback for AVIF-less browsers.
 *  - graphics/diagrams/plots: lossy 4:2:0 chroma (all lossy WebP, default
 *    AVIF) smears thin coloured lines and text, so graphics use 4:4:4 AVIF
 *    and LOSSLESS WebP - still 30-40% smaller than the original PNG.
 *
 * Settings an administrator may change live in conf/ (image_*); nothing
 * here needs them to work.
 */
final class metcomponents_image_policy
{
    /** Bump to invalidate every cached derivative (an encoding change). */
    public const VERSION = 1;

    /** Modern output formats, preferred first. */
    public const FORMATS = [
        'avif' => 'image/avif',
        'webp' => 'image/webp',
    ];

    /**
     * The only widths a derivative can have (plus a source's own width when
     * it is smaller than the largest). A request outside this set is not
     * ours to serve, so the cache is bounded no matter what a client asks
     * for - the resize token in the URL only proves the URL came from us.
     */
    public const WIDTHS = [320, 480, 640, 800, 960, 1280, 1600, 1920, 2560];

    /** Largest derivative ever produced (2x of a ~1280 css px column): the last of WIDTHS. */
    public const MAX_WIDTH = self::WIDTHS[8];

    /** Sources narrower than this are served as they are. */
    public const MIN_SOURCE_WIDTH = 240;

    /** Sources smaller than this gain nothing from extra requests. */
    public const MIN_SOURCE_BYTES = 8192;

    /** Neighbouring candidates differ by at least this factor (no redundant variants). */
    public const MIN_STEP = 1.5;

    /** Densest device pixel ratio a candidate is produced for. */
    public const MAX_DPR = 2;

    /** Layout width assumed for a fluid image: the widest content column (css px). */
    public const FLUID_CSS_WIDTH = 1200;

    /** Largest width core DokuWiki resizes (media_mod_image returns the original above it). */
    public const CORE_MAX_WIDTH = 2000;

    public const FIDELITIES = ['auto', 'high', 'lossless'];

    /** Source MIME types derivatives are made from (animated ones never: source::eligible()). */
    public const SOURCE_TYPES = ['image/jpeg', 'image/png', 'image/gif', 'image/webp', 'image/avif'];

    private static function conf(string $key, mixed $default): mixed
    {
        global $conf;
        $value = $conf['plugin']['metcomponents'][$key] ?? null;
        return $value === null || $value === '' ? $default : $value;
    }

    /** Master switch (setting `image_optimize`). */
    public static function enabled(): bool
    {
        return (bool) self::conf('image_optimize', 1);
    }

    /**
     * Output formats an administrator allows (setting `image_formats`,
     * comma separated), in preference order.
     *
     * @return list<string>
     */
    public static function formats(): array
    {
        $wanted = array_map('trim', explode(',', strtolower((string) self::conf('image_formats', 'avif,webp'))));
        // The administrator's order is the <picture>'s: browsers take the
        // first source whose type they support.
        return array_values(array_unique(array_filter(
            $wanted,
            static fn (string $format): bool => isset(self::FORMATS[$format]),
        )));
    }

    public static function maxPixels(): int
    {
        return max(1_000_000, (int) self::conf('image_max_pixels', 50_000_000));
    }

    public static function cacheMaxBytes(): int
    {
        return max(1, (int) self::conf('image_cache_max_mb', 512)) * 1024 * 1024;
    }

    /** Parallel encodes allowed at once across all requests. */
    public static function maxConcurrentEncodes(): int
    {
        return max(1, min(8, (int) self::conf('image_max_encodes', 2)));
    }

    public static function normalizeFidelity(?string $value): string
    {
        $value = strtolower(trim((string) $value));
        return in_array($value, self::FIDELITIES, true) ? $value : 'auto';
    }

    /**
     * Candidate widths for an image `$intrinsic` px wide shown at most
     * `$displayCss` css px wide (null: a fluid layout). Never wider than
     * the source (no upscaling), never denser than MAX_DPR, never two
     * candidates closer than MIN_STEP, always ending on a rung a request
     * can be validated against (isAllowedWidth()).
     *
     * @return list<int>
     */
    public static function ladder(int $intrinsic, ?int $displayCss = null, int $max = self::MAX_WIDTH): array
    {
        if ($intrinsic < self::MIN_SOURCE_WIDTH) {
            return [];
        }
        $limit = min($max, $intrinsic, ($displayCss ?? self::FLUID_CSS_WIDTH) * self::MAX_DPR);
        $limit = max($limit, self::MIN_SOURCE_WIDTH);
        $rungs = [];
        foreach (self::WIDTHS as $width) {
            if ($width >= $limit) {
                break;
            }
            if ($rungs === [] || $width >= end($rungs) * self::MIN_STEP) {
                $rungs[] = $width;
            }
        }
        $top = self::topRung($limit, $intrinsic, $max);
        if ($rungs !== [] && $top < end($rungs) * self::MIN_STEP) {
            array_pop($rungs);
        }
        $rungs[] = $top;
        return $rungs;
    }

    /**
     * The widest rung a ladder with this limit ends on: the smallest
     * standard width reaching it, or the source's own width when that is
     * smaller (and itself within `$max`) - never an arbitrary number, and
     * never past `$max`.
     */
    private static function topRung(int $limit, int $intrinsic, int $max): int
    {
        $reach = min($intrinsic, $max);
        foreach (self::WIDTHS as $width) {
            if ($width >= $limit && $width <= $reach) {
                return $width;
            }
        }
        if ($intrinsic <= $max) {
            return $intrinsic;
        }
        return (int) max(array_filter(self::WIDTHS, static fn (int $w): bool => $w <= $reach));
    }

    /** Whether a derivative `$width` px wide may be made from a source `$intrinsic` px wide. */
    public static function isAllowedWidth(int $width, int $intrinsic): bool
    {
        if ($width < self::MIN_SOURCE_WIDTH || $width > $intrinsic || $width > self::MAX_WIDTH) {
            return false;
        }
        return in_array($width, self::WIDTHS, true) || $width === $intrinsic;
    }

    /**
     * Encoder settings for one derivative.
     *
     * @param string $class `photo` or `graphic` (Classifier)
     * @return array{format: string, quality: int, lossless: bool, chroma444: bool, speed: int, effort: int}
     */
    public static function encoding(string $format, string $class, string $fidelity): array
    {
        $fidelity = self::normalizeFidelity($fidelity);
        $graphic = $class === 'graphic';
        $lossless = $fidelity === 'lossless';
        if ($format === 'webp') {
            // Lossy WebP is always 4:2:0, which smears the thin coloured
            // lines of plots: graphics stay lossless.
            return [
                'format' => 'webp',
                'quality' => $graphic || $lossless ? 100 : ($fidelity === 'high' ? 90 : 80),
                'lossless' => $graphic || $lossless,
                'chroma444' => false,
                'speed' => 0,
                'effort' => 4,
            ];
        }
        $quality = match (true) {
            $lossless => 100,
            $graphic => $fidelity === 'high' ? 85 : 75,
            default => $fidelity === 'high' ? 70 : 60,
        };
        return [
            'format' => $format,
            'quality' => $quality,
            'lossless' => $lossless,
            // Always 4:2:0 (AV1 main profile): iOS/iPadOS Safari cannot
            // decode 4:4:4 (high profile) AVIF, and the browser does not
            // fall back to the next <source> - the image just breaks.
            // Graphics still get a higher quality above.
            'chroma444' => false,
            'speed' => 6,
            'effort' => 0,
        ];
    }

    /** A short stable token of everything above that changes encoded bytes (cache key part). */
    public static function fingerprint(): string
    {
        static $memo = null;
        if ($memo === null) {
            $settings = [self::WIDTHS];
            foreach (array_keys(self::FORMATS) as $format) {
                foreach (['photo', 'graphic'] as $class) {
                    foreach (self::FIDELITIES as $fidelity) {
                        $settings[] = self::encoding($format, $class, $fidelity);
                    }
                }
            }
            $memo = substr(sha1(self::VERSION . json_encode($settings)), 0, 8);
        }
        return $memo;
    }
}
